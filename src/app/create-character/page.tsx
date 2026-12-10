"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAnchorWallet } from "@solana/wallet-adapter-react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { characterCreationFormSchema } from "@/app/create-character/form";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	type Character,
	CharacterClass,
	CharacterRace,
	type CharacterStats,
	MIN_CHARACTER_STAT_VALUE,
	STARTING_STATS_VALUES,
} from "@/models/types";
import { useSolanaService } from "@/services/solana.service";
import { useCharactersStore } from "@/stores/characters.store";
import { useCharacterStore } from "@/stores/selectedCharacter.store";

const STAT_FIELDS = [
	{ name: "strength", label: "Strength" },
	{ name: "dexterity", label: "Dexterity" },
	{ name: "constitution", label: "Constitution" },
	{ name: "intelligence", label: "Intelligence" },
	{ name: "wisdom", label: "Wisdom" },
	{ name: "charisma", label: "Charisma" },
] as const;

export default function CreateCharacterPage() {
	const [isSubmitting, setIsSubmitting] = useState(false);
	const router = useRouter();
	const { setCharacter } = useCharacterStore();
	const { addCharacter } = useCharactersStore();
	const { createCharacter } = useSolanaService();
	const wallet = useAnchorWallet();

	const form = useForm<z.infer<typeof characterCreationFormSchema>>({
		resolver: zodResolver(characterCreationFormSchema),
		defaultValues: {
			name: "",
			character_class: undefined,
			race: undefined,
			strength: MIN_CHARACTER_STAT_VALUE,
			dexterity: MIN_CHARACTER_STAT_VALUE,
			constitution: MIN_CHARACTER_STAT_VALUE,
			intelligence: MIN_CHARACTER_STAT_VALUE,
			wisdom: MIN_CHARACTER_STAT_VALUE,
			charisma: MIN_CHARACTER_STAT_VALUE,
		},
	});

	async function onSubmit(values: z.infer<typeof characterCreationFormSchema>) {
		setIsSubmitting(true);
		try {
			const stats: CharacterStats = {
				strength: values.strength,
				dexterity: values.dexterity,
				constitution: values.constitution,
				intelligence: values.intelligence,
				wisdom: values.wisdom,
				charisma: values.charisma,
			};

			const character: Character = {
				name: values.name,
				character_class: values.character_class,
				race: values.race,
				stats: stats,
			};

			await createCharacter(character);

			setCharacter(character);

			addCharacter(character);

			router.push("/account");
		} catch (error) {
			console.error("Failed to create character:", error);
		} finally {
			setIsSubmitting(false);
		}
	}

	return (
		<div className="container py-12">
			<h1 className="text-3xl font-bold tracking-tight mb-8">
				Create Your Character
			</h1>

			<Card className="max-w-2xl mx-auto">
				<CardHeader>
					<CardTitle>Character Details</CardTitle>
					<CardDescription>
						Create a new character to begin your adventure in the world of DnD
						Sol.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Form {...form}>
						<form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
							<FormField
								control={form.control}
								name="name"
								render={({ field }) => (
									<FormItem>
										<FormLabel>Character Name</FormLabel>
										<FormControl>
											<Input placeholder="Enter character name" {...field} />
										</FormControl>
										<FormMessage />
									</FormItem>
								)}
							/>

							<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
								<FormField
									control={form.control}
									name="race"
									render={({ field }) => (
										<FormItem>
											<FormLabel>Race</FormLabel>
											<Select
												onValueChange={field.onChange}
												defaultValue={field.value}
											>
												<FormControl>
													<SelectTrigger>
														<SelectValue placeholder="Select race" />
													</SelectTrigger>
												</FormControl>
												<SelectContent>
													{Object.values(CharacterRace).map((race) => (
														<SelectItem key={race} value={race}>
															{race}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
											<FormMessage />
										</FormItem>
									)}
								/>

								<FormField
									control={form.control}
									name="character_class"
									render={({ field }) => (
										<FormItem>
											<FormLabel>Class</FormLabel>
											<Select
												onValueChange={field.onChange}
												defaultValue={field.value}
											>
												<FormControl>
													<SelectTrigger>
														<SelectValue placeholder="Select class" />
													</SelectTrigger>
												</FormControl>
												<SelectContent>
													{Object.values(CharacterClass).map((charClass) => (
														<SelectItem key={charClass} value={charClass}>
															{charClass}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
											<FormMessage />
										</FormItem>
									)}
								/>
							</div>

							<div>
								<h3 className="text-lg font-medium mb-4">Character Stats</h3>
								<div className="grid grid-cols-2 md:grid-cols-3 gap-4">
									{STAT_FIELDS.map((stat) => (
										<FormField
											key={stat.name}
											control={form.control}
											name={stat.name}
											render={({ field }) => (
												<FormItem>
													<FormLabel>{stat.label}</FormLabel>
													<Select
														onValueChange={(value) => field.onChange(Number(value))}
														value={String(field.value)}
													>
														<FormControl>
															<SelectTrigger>
																<SelectValue placeholder="Select value" />
															</SelectTrigger>
														</FormControl>
														<SelectContent>
															{STARTING_STATS_VALUES.map((value) => (
																<SelectItem key={value} value={String(value)}>
																	{value}
																</SelectItem>
															))}
														</SelectContent>
													</Select>
													<FormMessage />
												</FormItem>
											)}
										/>
									))}
								</div>
							</div>

							{!wallet ? (
								<p className="text-sm text-muted-foreground text-center">
									Connect your wallet to create a character.
								</p>
							) : null}

							<Button
								type="submit"
								className="w-full"
								disabled={isSubmitting || !wallet}
							>
								{isSubmitting ? (
									<>
										<Loader2 className="mr-2 h-4 w-4 animate-spin" />
										Creating...
									</>
								) : (
									"Create Character"
								)}
							</Button>
						</form>
					</Form>
				</CardContent>
			</Card>
		</div>
	);
}
