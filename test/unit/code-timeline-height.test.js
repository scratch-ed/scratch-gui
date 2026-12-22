import getCodeTimelineHeight from '../../src/components/gui/code-timeline-height';
import {STAGE_DISPLAY_SIZES} from '../../src/lib/layout-constants';

test('calculates the same large-stage-equivalent height for large and small stages', () => {
    expect(getCodeTimelineHeight(800, 404, STAGE_DISPLAY_SIZES.large)).toBe(396);
    expect(getCodeTimelineHeight(800, 224, STAGE_DISPLAY_SIZES.small)).toBe(396);
    expect(getCodeTimelineHeight(200, 404, STAGE_DISPLAY_SIZES.large)).toBe(0);
});
