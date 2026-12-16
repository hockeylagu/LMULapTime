import type { CornerSegmentKind } from '../../../../shared/types/corners/cornerPasses.js';
import { storedSetting } from '../../../utils/storedSetting.js';

/** What the Consistency panel's corners are: the class's sequences (the default) or the official turns. */
export const consistencySegments = storedSetting<CornerSegmentKind>('lmu-consistency-segments-v1',
  saved => (saved === 'turns' ? 'turns' : 'sequences'));
