import type { FullResult } from '@playwright/test/reporter';

// Gate responses and Playwright errors can both echo credentials.
export default class ProtectedSmokeReporter {
  onEnd(result: FullResult) {
    console.log(`Protected deployment smoke check: ${result.status}`);
  }
}
