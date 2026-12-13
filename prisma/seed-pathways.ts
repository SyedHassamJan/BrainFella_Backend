/**
 * Loads the structured activities (pathway + general, src/cbt/activity-catalog.ts)
 * into cbt_exercises. Safe to re-run: upserts by slug and never touches
 * admin-created exercises or anyone's entries.
 *
 *   npm run seed:pathways
 */
import { PrismaClient } from '@prisma/client';
import { ALL_ACTIVITIES } from '../src/cbt/activity-catalog';
import { ACTIVITY_UR } from '../src/cbt/pathway-activities-ur';

async function main() {
  const prisma = new PrismaClient();
  try {
    for (const a of ALL_ACTIVITIES) {
      const data = {
        title: a.title,
        description: a.description,
        category: a.category,
        steps: a.steps,
        duration: a.duration,
        difficulty: a.difficulty,
        pathway: a.pathway,
        fields: a.fields as object[],
        safetyNote: a.safetyNote,
        translations: ACTIVITY_UR[a.slug] ? { ur: { ...ACTIVITY_UR[a.slug], status: 'DRAFT' } } : undefined,
        isActive: true,
      };
      // reviewStatus is only set on create, so a clinician's approval is never overwritten by a re-run.
      await prisma.cbtExercise.upsert({ where: { slug: a.slug }, create: { slug: a.slug, ...data }, update: data });
      console.log(`  ${(a.pathway ?? 'GENERAL').padEnd(9)} ${a.title}`);
    }
    console.log(`Seeded ${ALL_ACTIVITIES.length} structured activities.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
