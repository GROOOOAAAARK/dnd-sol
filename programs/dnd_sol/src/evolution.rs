use anchor_lang::prelude::*;

use crate::character::{Character, CharacterClass, CharacterStats};
use crate::error_codes::ErrorCodes;

/// Cumulative XP required to *reach* each level (official D&D 5e table).
/// Index `i` is the XP needed for level `i + 1`; index 19 = level 20.
pub const XP_TABLE: [u32; 20] = [
    0, 300, 900, 2_700, 6_500, 14_000, 23_000, 34_000, 48_000, 64_000, 85_000, 100_000, 120_000,
    140_000, 165_000, 195_000, 225_000, 265_000, 305_000, 355_000,
];

pub const MAX_LEVEL: u8 = 20;
pub const MAX_ABILITY_SCORE: u8 = 20;

/// Levels that grant an Ability Score Improvement, in order.
pub const ASI_LEVELS: [u8; 5] = [4, 8, 12, 16, 19];
/// One ASI is spent as `+2` to one ability or `+1/+1` to two.
pub const ASI_CHOICES_PER_LEVEL: usize = 2;
/// Flattened ASI slots carried by a `CompletionTicket`.
pub const ASI_SLOTS: usize = ASI_LEVELS.len() * ASI_CHOICES_PER_LEVEL;

/// Per-`(character, adventure)` replay guard. `revision` increments once per
/// claim and `nonce` is strictly increasing. A zeroed `character` means the
/// record was just created by `init_if_needed` and has not been claimed yet.
#[account]
pub struct CompletionRecord {
    pub character: Pubkey,
    pub adventure_id: [u8; 32],
    pub revision: u64,
    pub last_nonce: u64,
    pub bump: u8,
}

impl CompletionRecord {
    pub const SEED: &'static [u8] = b"completion";
    pub const SPACE: usize = 32 + 32 + 8 + 8 + 1;

    /// A claim is accepted when it advances the revision by exactly one and
    /// strictly increases the nonce.
    pub fn accepts(&self, revision: u64, nonce: u64) -> bool {
        revision == self.revision.saturating_add(1) && nonce > self.last_nonce
    }
}

/// 5e hit die per class.
pub fn hit_die(class: &CharacterClass) -> u8 {
    match class {
        CharacterClass::Barbarian => 12,
        CharacterClass::Warrior => 10,
        CharacterClass::Monk | CharacterClass::Thief | CharacterClass::Druid => 8,
        CharacterClass::Wizard | CharacterClass::Sorcerer => 6,
    }
}

/// 5e "fixed" hit points per level: `die / 2 + 1` (d12→7, d10→6, d8→5, d6→4).
pub fn hit_die_average(class: &CharacterClass) -> i16 {
    hit_die(class) as i16 / 2 + 1
}

/// Level-1 HP: hit-die max + Constitution modifier, minimum 1.
pub fn starting_hit_points(class: &CharacterClass, constitution: u8) -> u16 {
    (hit_die(class) as i16 + Character::ability_score_modifier(constitution) as i16).max(1) as u16
}

/// Ability a choice points at (encoded as a `u8` on the wire).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum AbilityIndex {
    #[default]
    Strength,
    Dexterity,
    Constitution,
    Intelligence,
    Wisdom,
    Charisma,
}

/// One ASI slot: `+amount` to `ability`. `amount` is 1 or 2 (`0` = unused).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct AsiChoice {
    pub ability: AbilityIndex,
    pub amount: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct EvolutionOutcome {
    pub levels_gained: u8,
    pub asi_applied: u8,
}

/// Applies `xp_delta` and levels up **one level at a time** against the next
/// threshold. `level` and `experience` are stored, so already-granted levels are
/// never recomputed. Applies ASI choices for each ASI level crossed and fully
/// heals when at least one level is gained.
pub fn apply_xp(
    character: &mut Character,
    xp_delta: u32,
    asi: &[AsiChoice; ASI_SLOTS],
) -> Result<EvolutionOutcome> {
    let class = character.attributes.class.clone();
    character.attributes.experience = character.attributes.experience.saturating_add(xp_delta);

    let mut levels_gained: u8 = 0;
    let mut asi_applied: u8 = 0;

    // `XP_TABLE[level]` is the XP needed to move from `level` to `level + 1`.
    while character.attributes.level < MAX_LEVEL
        && character.attributes.experience >= XP_TABLE[character.attributes.level as usize]
    {
        character.attributes.level += 1;
        levels_gained = levels_gained.saturating_add(1);

        let con_mod = Character::ability_score_modifier(character.stats.constitution) as i16;
        let gain = (hit_die_average(&class) + con_mod).max(1) as u16;
        character.stats.hit_points = character.stats.hit_points.saturating_add(gain);

        if let Some(slot) = asi_slot(character.attributes.level) {
            let base = slot * ASI_CHOICES_PER_LEVEL;
            let first = asi[base];
            let second = asi[base + 1];
            require!(
                first.amount + second.amount == 2,
                ErrorCodes::InvalidAsiChoice
            );
            apply_asi(&mut character.stats, first)?;
            apply_asi(&mut character.stats, second)?;
            asi_applied = asi_applied.saturating_add(1);
        }
    }

    if levels_gained > 0 {
        character.stats.health = character.stats.hit_points;
    }

    Ok(EvolutionOutcome {
        levels_gained,
        asi_applied,
    })
}

fn asi_slot(level: u8) -> Option<usize> {
    ASI_LEVELS.iter().position(|&asi_level| asi_level == level)
}

fn apply_asi(stats: &mut CharacterStats, choice: AsiChoice) -> Result<()> {
    require!(choice.amount <= 2, ErrorCodes::InvalidAsiChoice);
    if choice.amount == 0 {
        return Ok(());
    }

    let field = match choice.ability {
        AbilityIndex::Strength => &mut stats.strength,
        AbilityIndex::Dexterity => &mut stats.dexterity,
        AbilityIndex::Constitution => &mut stats.constitution,
        AbilityIndex::Intelligence => &mut stats.intelligence,
        AbilityIndex::Wisdom => &mut stats.wisdom,
        AbilityIndex::Charisma => &mut stats.charisma,
    };

    require!(
        *field as u16 + choice.amount as u16 <= MAX_ABILITY_SCORE as u16,
        ErrorCodes::AbilityScoreCapReached
    );
    *field += choice.amount;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn character(class: CharacterClass, constitution: u8) -> Character {
        let mut character = Character::default();
        character.attributes.class = class;
        character.attributes.level = 1;
        character.attributes.experience = 0;
        character.stats.constitution = constitution;
        character.stats.hit_points = 10;
        character.stats.health = 10;
        character
    }

    fn no_asi() -> [AsiChoice; ASI_SLOTS] {
        [AsiChoice::default(); ASI_SLOTS]
    }

    fn asi_at(slot: usize, ability: AbilityIndex, amount: u8) -> [AsiChoice; ASI_SLOTS] {
        let mut asi = no_asi();
        asi[slot * ASI_CHOICES_PER_LEVEL] = AsiChoice { ability, amount };
        asi
    }

    fn split_asi() -> [AsiChoice; ASI_SLOTS] {
        let mut asi = no_asi();
        for slot in 0..ASI_LEVELS.len() {
            asi[slot * ASI_CHOICES_PER_LEVEL] = AsiChoice {
                ability: AbilityIndex::Strength,
                amount: 1,
            };
            asi[slot * ASI_CHOICES_PER_LEVEL + 1] = AsiChoice {
                ability: AbilityIndex::Dexterity,
                amount: 1,
            };
        }
        asi
    }

    #[test]
    fn xp_table_matches_5e() {
        assert_eq!(XP_TABLE[0], 0);
        assert_eq!(XP_TABLE[1], 300);
        assert_eq!(XP_TABLE[4], 6_500);
        assert_eq!(XP_TABLE[19], 355_000);
    }

    #[test]
    fn hit_die_and_average_per_class() {
        assert_eq!(hit_die(&CharacterClass::Barbarian), 12);
        assert_eq!(hit_die(&CharacterClass::Warrior), 10);
        assert_eq!(hit_die(&CharacterClass::Monk), 8);
        assert_eq!(hit_die(&CharacterClass::Wizard), 6);
        assert_eq!(hit_die_average(&CharacterClass::Barbarian), 7);
        assert_eq!(hit_die_average(&CharacterClass::Wizard), 4);
    }

    #[test]
    fn starting_hp_is_hit_die_max_plus_con_mod_floored_at_one() {
        assert_eq!(starting_hit_points(&CharacterClass::Warrior, 14), 12); // 10 + 2
        assert_eq!(starting_hit_points(&CharacterClass::Wizard, 1), 1); // 6 - 5 → 1
        assert_eq!(starting_hit_points(&CharacterClass::Barbarian, 10), 12);
    }

    #[test]
    fn a_single_level_up_costs_the_next_threshold() {
        let mut c = character(CharacterClass::Warrior, 10);
        let outcome = apply_xp(&mut c, 300, &no_asi()).unwrap();
        assert_eq!(outcome.levels_gained, 1);
        assert_eq!(c.attributes.level, 2);
        assert_eq!(c.attributes.experience, 300);
        assert_eq!(c.stats.hit_points, 16); // d10 average 6 + con mod 0
    }

    #[test]
    fn below_threshold_does_not_level() {
        let mut c = character(CharacterClass::Warrior, 10);
        let outcome = apply_xp(&mut c, 299, &no_asi()).unwrap();
        assert_eq!(outcome.levels_gained, 0);
        assert_eq!(c.attributes.level, 1);
        assert_eq!(c.attributes.experience, 299);
        assert_eq!(c.stats.hit_points, 10);
    }

    #[test]
    fn multi_level_jump_levels_once_per_threshold_and_applies_asi() {
        // 0 → 3000 crosses levels 2 (300), 3 (900) and 4 (2700).
        let mut c = character(CharacterClass::Warrior, 10);
        let outcome = apply_xp(&mut c, 3_000, &asi_at(0, AbilityIndex::Strength, 2)).unwrap();
        assert_eq!(outcome.levels_gained, 3);
        assert_eq!(outcome.asi_applied, 1);
        assert_eq!(c.attributes.level, 4);
        assert_eq!(c.stats.hit_points, 28); // 10 + 3 × 6
        assert_eq!(c.stats.strength, 2); // level-4 ASI
        assert_eq!(c.stats.health, 28); // full heal
    }

    #[test]
    fn already_granted_levels_are_not_recomputed() {
        let mut c = character(CharacterClass::Warrior, 10);
        c.attributes.level = 5;
        c.attributes.experience = 6_500;
        c.stats.hit_points = 34;
        c.stats.health = 12;
        // 100 XP stays below the level-6 threshold (14_000): nothing changes.
        let outcome = apply_xp(&mut c, 100, &no_asi()).unwrap();
        assert_eq!(outcome.levels_gained, 0);
        assert_eq!(c.attributes.level, 5);
        assert_eq!(c.stats.hit_points, 34);
        assert_eq!(c.stats.health, 12); // no level, so no heal
    }

    #[test]
    fn level_up_fully_heals() {
        let mut c = character(CharacterClass::Warrior, 10);
        c.stats.health = 3;
        apply_xp(&mut c, 300, &no_asi()).unwrap();
        assert_eq!(c.stats.health, c.stats.hit_points);
    }

    #[test]
    fn asi_can_split_one_point_into_two_abilities() {
        let mut c = character(CharacterClass::Warrior, 10);
        let mut asi = no_asi();
        asi[0] = AsiChoice {
            ability: AbilityIndex::Strength,
            amount: 1,
        };
        asi[1] = AsiChoice {
            ability: AbilityIndex::Dexterity,
            amount: 1,
        };
        apply_xp(&mut c, 2_700, &asi).unwrap();
        assert_eq!(c.attributes.level, 4);
        assert_eq!(c.stats.strength, 1);
        assert_eq!(c.stats.dexterity, 1);
    }

    #[test]
    fn asi_rejects_a_malformed_allocation() {
        let mut c = character(CharacterClass::Warrior, 10);
        let asi = asi_at(0, AbilityIndex::Strength, 1); // sums to 1, not 2
        assert!(apply_xp(&mut c, 2_700, &asi).is_err());
    }

    #[test]
    fn asi_cannot_exceed_the_ability_cap() {
        let mut c = character(CharacterClass::Warrior, 10);
        c.stats.strength = 20;
        assert!(apply_xp(&mut c, 2_700, &asi_at(0, AbilityIndex::Strength, 2)).is_err());
    }

    #[test]
    fn negative_con_mod_still_gains_at_least_one_hp() {
        let mut c = character(CharacterClass::Wizard, 1); // con mod -5, d6 average 4
        apply_xp(&mut c, 300, &no_asi()).unwrap();
        assert_eq!(c.stats.hit_points, 11); // 10 + max(1, 4 - 5)
    }

    #[test]
    fn level_is_capped_at_twenty() {
        let mut c = character(CharacterClass::Warrior, 10);
        let outcome = apply_xp(&mut c, u32::MAX, &split_asi()).unwrap();
        assert_eq!(c.attributes.level, MAX_LEVEL);
        assert_eq!(outcome.levels_gained, 19); // 1 → 20
        assert_eq!(outcome.asi_applied, ASI_LEVELS.len() as u8);
    }

    /// The shared fixture is consumed by the TS test; this keeps the Rust
    /// constants from drifting away from it.
    #[test]
    fn golden_fixture_matches_constants() {
        const FIXTURE: &str =
            include_str!("../../../tests/fixtures/evolution-curve-golden.json");
        assert!(FIXTURE.contains("355000"));
        assert!(FIXTURE.contains("\"die\": 12"));
        assert!(FIXTURE.contains("\"asiLevels\": [4, 8, 12, 16, 19]"));
    }

    #[test]
    fn completion_record_accepts_only_the_next_revision_and_nonce() {
        let mut record = CompletionRecord {
            character: Pubkey::new_from_array([1u8; 32]),
            adventure_id: [0u8; 32],
            revision: 0,
            last_nonce: 0,
            bump: 0,
        };
        assert!(record.accepts(1, 1));
        assert!(!record.accepts(2, 1)); // revision must advance by one
        assert!(!record.accepts(1, 0)); // nonce must increase

        record.revision = 3;
        record.last_nonce = 42;
        assert!(record.accepts(4, 43));
        assert!(!record.accepts(4, 42)); // nonce not greater
        assert!(!record.accepts(3, 43)); // revision not the next one
    }
}
