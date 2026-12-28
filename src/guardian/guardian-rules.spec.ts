import { GUARDIAN_PERMISSION_KEYS, INVITE_ALPHABET, cleanPermissions, normalizeInviteCode } from './guardian-permissions';
import { shouldFlagSleep } from 'src/mood/sleep-rule';
import { auditTarget } from 'src/audit/audit.interceptor';
import { describeAccess } from 'src/audit/audit.service';
import { PATHWAY_ACTIVITIES } from 'src/cbt/pathway-activities';
import { ACTIVITY_UR } from 'src/cbt/pathway-activities-ur';
import { PATHWAYS } from 'src/pathway/pathway-content';
import { OPTION_UR, QUESTION_UR } from 'src/pathway/pathway-content-ur';

describe('guardian permissions', () => {
  it('keeps only known keys, once, in a stable order', () => {
    expect(cleanPermissions(['APPOINTMENTS', 'JOURNAL', 'MOOD_SLEEP', 'MOOD_SLEEP'])).toEqual(['MOOD_SLEEP', 'APPOINTMENTS']);
  });
  it('never offers private content as a category to browse', () => {
    expect(GUARDIAN_PERMISSION_KEYS.join(' ')).not.toMatch(/JOURNAL|CHAT|NOTE|QUESTIONNAIRE|ANSWER/);
  });
  it('sharing crisis words needs the crisis email itself to be on', () => {
    expect(cleanPermissions(['CRISIS_WORDS'])).toEqual([]);
    expect(cleanPermissions(['CRISIS_WORDS', 'CRISIS_ALERT'])).toEqual(['CRISIS_ALERT', 'CRISIS_WORDS']);
  });
  it('normalizes invite codes typed with spaces, dashes or lowercase', () => {
    expect(normalizeInviteCode(' ab3d-ef9h ')).toBe('AB3DEF9H');
  });
  it('uses no look-alike characters in codes', () => {
    expect(INVITE_ALPHABET).not.toMatch(/[01OIL]/);
  });
});

describe('sleep rule', () => {
  it('flags 3 or more check-ins under 5 hours', () => {
    expect(shouldFlagSleep([4, 4.5, 3, 8])).toBe(true);
  });
  it('does not flag 2 short nights, exactly 5 hours, or missing values', () => {
    expect(shouldFlagSleep([4, 4, 5, 5, null, null])).toBe(false);
  });
});

describe('audit target', () => {
  it('records a therapist reading a patient', () => {
    expect(auditTarget('THERAPIST', 'GET', '/journal/patient/:patientId', { patientId: 'p1' })).toEqual({
      action: 'GET /journal/patient/:patientId',
      resourceType: 'journal',
      subjectUserId: 'p1',
    });
  });
  it('records changes by guardians/admins even without a patient id', () => {
    expect(auditTarget('ADMIN', 'PATCH', '/admin/user/:id/deactivate', { id: 'x' })?.subjectUserId).toBeNull();
  });
  it('ignores patients and plain reads without a patient', () => {
    expect(auditTarget('PATIENT', 'GET', '/journal/patient/:patientId', { patientId: 'p1' })).toBeNull();
    expect(auditTarget('THERAPIST', 'GET', '/notification/my', {})).toBeNull();
  });
  it('describes access in plain words', () => {
    expect(describeAccess('GET /mood/patient/:patientId', 'mood')).toBe('Viewed your check-ins');
    expect(describeAccess('POST /guardian/patients/:patientId/observations', 'guardian')).toBe('Added a guardian observation');
  });
});

describe('Urdu translations line up with the English content', () => {
  it('every pathway question and option has Urdu text', () => {
    for (const def of Object.values(PATHWAYS)) {
      for (const q of def.questions) {
        expect(QUESTION_UR[q.id]?.text).toBeTruthy();
        for (const o of q.options ?? []) expect(OPTION_UR[o]).toBeTruthy();
      }
    }
  });
  it('every activity field is translated, with the same number of options', () => {
    for (const a of PATHWAY_ACTIVITIES) {
      const ur = ACTIVITY_UR[a.slug];
      expect(ur).toBeDefined();
      expect(ur.steps).toHaveLength(a.steps.length);
      for (const f of a.fields) {
        expect(ur.fields[f.key]?.label).toBeTruthy();
        if (f.options) expect(ur.fields[f.key].options).toHaveLength(f.options.length);
      }
    }
  });
});
