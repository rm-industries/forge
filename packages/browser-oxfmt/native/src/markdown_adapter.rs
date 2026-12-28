//! Adapts browser policy to upstream Oxfmt; formatting algorithms stay in the pinned crates.
//! This module owns the supported embedded-language dispatch, not a formatter implementation.

use oxc_allocator::Allocator;
use oxc_formatter::{ExpressionLayout, ExpressionRoot, JsEmbeddedIn, JsRoot, JsxMarkup};
use oxc_formatter_core::{DispatchResponse, FormatSession, InputKind, SessionServices};
use oxc_formatter_core::{IndentStyle, IndentWidth, LineEnding, LineWidth};
use oxc_formatter_htmlish::{
    AstroExpressionPosition, HtmlishFormatOptions, HtmlishVariant, JsInAstroExpression,
};
use oxc_formatter_markdown::{MarkdownFormatOptions, ProseWrap};
use serde::Deserialize;
use std::sync::Arc;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Options {
    #[serde(default)]
    sort_imports: bool,
    #[serde(default)]
    sort_tailwindcss: bool,
    #[serde(default)]
    sort_package_json: bool,
    #[serde(default)]
    trailing_comma: Option<String>,
    print_width: u16,
    tab_width: u8,
    single_quote: bool,
    prose_wrap: String,
    end_of_line: String,
    use_tabs: bool,
    embedded_language_formatting: String,
}

// Astro delegates expressions to TSX with the surrounding markup already formatted.
fn js_context(astro: Option<&JsInAstroExpression>) -> (JsRoot, JsEmbeddedIn) {
    let Some(part) = astro else {
        return (
            JsRoot::Program {
                semicolons: oxc_formatter::ProgramSemicolons::LoneJsxOmitted,
                layout: oxc_formatter::ProgramLayout::Bare,
            },
            JsEmbeddedIn::default(),
        );
    };
    let embedded = JsEmbeddedIn {
        inlines_code: true,
        markup_as_html: part.markup_as_html,
        jsx_markup: Some(JsxMarkup {
            children: JsInAstroExpression::MARKUP_CHILDREN,
            reads_raw_text: JsInAstroExpression::READS_RAW_TEXT,
            js_string_attributes: JsInAstroExpression::JS_STRING_ATTRIBUTES,
        }),
        ..Default::default()
    };
    let layout = match part.position {
        AstroExpressionPosition::Child => ExpressionLayout::JsxContainer { child: true },
        AstroExpressionPosition::Attribute | AstroExpressionPosition::Prop => {
            ExpressionLayout::JsxContainer { child: false }
        }
        AstroExpressionPosition::Spread => ExpressionLayout::JsxSpread,
        AstroExpressionPosition::Markup => ExpressionLayout::Bare,
        AstroExpressionPosition::Empty => return (JsRoot::EmptyJsxContainer, embedded),
    };
    (
        JsRoot::Expression(ExpressionRoot {
            layout,
            in_parens: part.position.reads_as_one_value(),
            tailwind_classes: part.tailwind_classes,
            ends_at_double_brace: false,
            reads_as_statements: false,
            host_suffix: 0,
        }),
        embedded,
    )
}

pub fn format_markdown(source: &[u8], options: &[u8]) -> Result<String, String> {
    let source = std::str::from_utf8(source).map_err(|error| error.to_string())?;
    let input: Options = serde_json::from_slice(options).map_err(|error| error.to_string())?;
    if input.embedded_language_formatting != "auto" {
        return Err("Browser formatting requires embeddedLanguageFormatting: auto".into());
    }
    if input
        .trailing_comma
        .as_deref()
        .is_some_and(|value| value != "all")
    {
        return Err("Browser formatting only supports trailingComma: all".into());
    }
    // Physical input is always Markdown; sortPackageJson only applies to package.json.
    let _ = input.sort_package_json;
    let options = MarkdownFormatOptions {
        indent_style: if input.use_tabs {
            IndentStyle::Tab
        } else {
            IndentStyle::Space
        },
        indent_width: IndentWidth::try_from(input.tab_width).map_err(|error| error.to_string())?,
        line_width: LineWidth::try_from(input.print_width).map_err(|error| error.to_string())?,
        line_ending: match input.end_of_line.as_str() {
            "lf" => LineEnding::Lf,
            "crlf" => LineEnding::Crlf,
            "cr" => LineEnding::Cr,
            _ => return Err("Unsupported endOfLine".into()),
        },
        prose_wrap: match input.prose_wrap.as_str() {
            "always" => ProseWrap::Always,
            "never" => ProseWrap::Never,
            "preserve" => ProseWrap::Preserve,
            _ => return Err("Unsupported proseWrap".into()),
        },
        quote_style: if input.single_quote {
            oxc_formatter_markdown::QuoteStyle::Single
        } else {
            oxc_formatter_markdown::QuoteStyle::Double
        },
    };
    let allocator = Allocator::new();
    // Native callers supply their own embed dispatcher; every fence inherits its host Markdown policy.
    let session = FormatSession::with_services(
        &allocator,
        InputKind::PhysicalFile,
        SessionServices {
            dispatcher: Some(Arc::new(move |session, request| {
                let result = match request.language {
                    "yaml" | "yml" => oxc_formatter_yaml::format_to_ir(
                        session,
                        request.text,
                        oxc_formatter_yaml::YamlFormatOptions {
                            indent_width: options.indent_width,
                            line_width: options.line_width,
                            line_ending: options.line_ending,
                            quote_style: if input.single_quote {
                                oxc_formatter_yaml::QuoteStyle::Single
                            } else {
                                oxc_formatter_yaml::QuoteStyle::Double
                            },
                            prose_wrap: match options.prose_wrap {
                                ProseWrap::Always => oxc_formatter_yaml::ProseWrap::Always,
                                ProseWrap::Never => oxc_formatter_yaml::ProseWrap::Never,
                                ProseWrap::Preserve => oxc_formatter_yaml::ProseWrap::Preserve,
                            },
                            ..Default::default()
                        },
                    )
                    .ok(),
                    "css" => oxc_formatter_css::format_to_ir(
                        session,
                        request.text,
                        oxc_formatter_css::CssFormatOptions {
                            indent_style: options.indent_style,
                            indent_width: options.indent_width,
                            line_width: options.line_width,
                            line_ending: options.line_ending,
                            quote_style: if input.single_quote {
                                oxc_formatter_css::QuoteStyle::Single
                            } else {
                                oxc_formatter_css::QuoteStyle::Double
                            },
                            sort_tailwindcss: input.sort_tailwindcss,
                            ..Default::default()
                        },
                        None,
                    )
                    .ok(),
                    "md" | "markdown" => {
                        oxc_formatter_markdown::format_to_ir(session, request.text, options, false)
                            .ok()
                    }
                    "astro" => oxc_formatter_htmlish::format_to_ir(
                        session,
                        request.text,
                        HtmlishFormatOptions {
                            variant: HtmlishVariant::Astro,
                            indent_style: options.indent_style,
                            indent_width: options.indent_width,
                            line_width: options.line_width,
                            line_ending: options.line_ending,
                            ..Default::default()
                        },
                        Some(Default::default()),
                    )
                    .ok(),
                    "ts" | "typescript" | "js" | "javascript" | "tsx" => {
                        let extension = match request.language {
                            "typescript" => "ts",
                            "javascript" => "js",
                            other => other,
                        };
                        let (root, embedded) =
                            js_context(request.parent_context_as::<JsInAstroExpression>());
                        oxc_formatter::format_to_ir(
                            session,
                            request.text,
                            oxc_span::SourceType::from_extension(extension).unwrap(),
                            oxc_formatter::JsFormatOptions {
                                indent_style: options.indent_style,
                                indent_width: options.indent_width,
                                line_width: options.line_width,
                                line_ending: options.line_ending,
                                sort_imports: input
                                    .sort_imports
                                    .then(oxc_formatter::SortImportsOptions::default),
                                quote_style: if input.single_quote {
                                    oxc_formatter::QuoteStyle::Single
                                } else {
                                    oxc_formatter::QuoteStyle::Double
                                },
                                ..Default::default()
                            },
                            root,
                            embedded,
                            request.preformatted,
                        )
                        .ok()
                    }
                    _ => return Ok(DispatchResponse::PreserveOriginal),
                };
                // Match upstream preservation when an embedded snippet cannot be formatted.
                Ok(match result {
                    Some(ir) => DispatchResponse::Formatted(ir),
                    None => DispatchResponse::PreserveOriginal,
                })
            })),
            ..Default::default()
        },
    );
    let formatted = oxc_formatter_markdown::format_with_session(&session, source, options)
        .map_err(|error| error.to_string())?;
    formatted
        .print()
        .map(|printed| printed.into_code())
        .map_err(|error| error.to_string())
}
