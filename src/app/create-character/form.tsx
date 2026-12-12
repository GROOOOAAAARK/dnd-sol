import { z } from "zod";

import {
	areStatsRespecting27Rule,
	CharacterClass,
	CharacterRace,
	MAX_CHARACTER_STAT_VALUE,
	MIN_CHARACTER_STAT_VALUE,
	RULE_27_STATS,
} from "@/models/types";

export const characterCreationFormSchema = z
	.object({
		name: z.string().min(2, {
			message: "Name must be at least 2 characters.",
		}),
		character_class: z.nativeEnum(CharacterClass, {
			required_error: "Please select a class.",
		}),
		race: z.nativeEnum(CharacterRace, {
			required_error: "Please select a race.",
		}),
		strength: z.coerce
			.number()
			.min(MIN_CHARACTER_STAT_VALUE)
			.max(MAX_CHARACTER_STAT_VALUE),
		dexterity: z.coerce
			.number()
			.min(MIN_CHARACTER_STAT_VALUE)
			.max(MAX_CHARACTER_STAT_VALUE),
		constitution: z.coerce
			.number()
			.min(MIN_CHARACTER_STAT_VALUE)
			.max(MAX_CHARACTER_STAT_VALUE),
		intelligence: z.coerce
			.number()
			.min(MIN_CHARACTER_STAT_VALUE)
			.max(MAX_CHARACTER_STAT_VALUE),
		wisdom: z.coerce
			.number()
			.min(MIN_CHARACTER_STAT_VALUE)
			.max(MAX_CHARACTER_STAT_VALUE),
		charisma: z.coerce
			.number()
			.min(MIN_CHARACTER_STAT_VALUE)
			.max(MAX_CHARACTER_STAT_VALUE),
	})
	.refine(
		(data) =>
			areStatsRespecting27Rule({
				strength: data.strength,
				dexterity: data.dexterity,
				constitution: data.constitution,
				intelligence: data.intelligence,
				wisdom: data.wisdom,
				charisma: data.charisma,
			}),
		{
			message:
				"Stats setting at creation must respect the rule 27, and equal " +
				RULE_27_STATS,
			path: ["root"],
		},
	);
