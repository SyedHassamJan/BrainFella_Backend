/**
 * Published self-help material that uses the same technique as an activity.
 * Our wording is our own (the publishers hold copyright), so this says "same
 * technique as", never "taken from". Only sources that were actually checked
 * are listed; the rest of the activities have none yet.
 */
export interface ActivitySource {
  title: string;
  url: string;
}

const MANCHESTER: ActivitySource = {
  title: 'Obsessive Compulsive Disorder: A Self-Help Book (Lovell and Gega, University of Manchester)',
  url: 'https://documents.manchester.ac.uk/display.aspx?DocID=47030',
};
const BALANCE: ActivitySource = {
  title: 'Keeping Your Balance, Module 3 (Centre for Clinical Interventions, Western Australia)',
  url: 'https://www.cci.health.wa.gov.au/-/media/CCI/Consumer-Modules/Keeping-Your-Balance/Keeping-Your-Balance---03---Self-Monitoring-for-Relapse-Prevention.pdf',
};

export const ACTIVITY_SOURCES: Record<string, ActivitySource> = {
  'ocd-cycle-map': MANCHESTER,
  'ocd-reassurance-tracker': MANCHESTER,
  'bp-warning-signs': BALANCE,
  'bp-relapse-plan': BALANCE,
  'gen-worry-time': {
    title: 'What? Me Worry!?!, Module 3 (Centre for Clinical Interventions, Western Australia)',
    url: 'https://www.cci.health.wa.gov.au/-/media/CCI/Consumer-Modules/What-Me-Worry/What-Me-Worry--03--Negative-Beliefs-About-Worry-Uncontrollability.pdf',
  },
};

export function withSource<T extends { slug: string | null }>(exercise: T): T & { source: ActivitySource | null } {
  return { ...exercise, source: (exercise.slug && ACTIVITY_SOURCES[exercise.slug]) || null };
}
