import { GENERAL_ACTIVITIES, GeneralActivity } from './general-activities';
import { PATHWAY_ACTIVITIES, PathwayActivity } from './pathway-activities';

/** Every seeded structured activity: the pathway ones plus the general ones. */
export const ALL_ACTIVITIES: (PathwayActivity | GeneralActivity)[] = [...PATHWAY_ACTIVITIES, ...GENERAL_ACTIVITIES];
