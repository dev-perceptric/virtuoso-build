import { libraryUtils } from '../library/library-utils';

import { chatUtils } from './chat-utils';

export function chatProblemOf(error: unknown): string {
  return chatUtils.problemText(libraryUtils.codeOf(error));
}
