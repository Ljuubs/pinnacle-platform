// Writes the content-loading migration from the files in content/.
// Run with: npm run content:migration

import { writeFileSync } from "node:fs";

import questionFile from "../content/questions-current.json" with { type: "json" };
import narrativeFile from "../content/narratives-v17.json" with { type: "json" };
import {
  buildContentMigration,
  type NarrativeFile,
  type QuestionFile,
} from "../src/lib/content/migration.ts";
import { CONTENT_MIGRATION_PATH } from "../src/lib/content/paths.ts";

const sql = buildContentMigration(questionFile as QuestionFile, narrativeFile as NarrativeFile);
writeFileSync(new URL(`../${CONTENT_MIGRATION_PATH}`, import.meta.url), sql);
console.log(`Wrote ${CONTENT_MIGRATION_PATH}`);
