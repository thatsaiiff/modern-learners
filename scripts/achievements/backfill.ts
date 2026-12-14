import prisma from "../../lib/prisma";
import { StudentStatus } from "@prisma/client";
import { evaluateStudentAchievements } from "../../lib/services/achievement-engine.service";

async function main() {
  const apply = process.argv.includes("--apply");
  const students = await prisma.student.findMany({
    where: { status: StudentStatus.ACTIVE },
    select: { id: true, studentCode: true, name: true },
    orderBy: { studentCode: "asc" },
  });

  console.log(
    `[Achievements Backfill] Mode=${apply ? "APPLY" : "DRY_RUN"} · Active Students=${students.length}`,
  );

  let totalNew = 0;
  let totalEarned = 0;

  for (const stu of students) {
    const res = await evaluateStudentAchievements(stu.id, { persist: apply });
    totalNew += res.newlyUnlocked.length;
    totalEarned += res.earnedCount;
    console.log(
      ` - ${stu.studentCode} (${stu.name}): earned=${res.earnedCount}/${res.eligibleCount}, newlyUnlocked=${res.newlyUnlocked.length}`,
    );
  }

  console.log(
    `[Achievements Backfill] Done · totalEarned=${totalEarned} · newlyPersisted=${apply ? totalNew : 0} (candidates=${totalNew})`,
  );
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
