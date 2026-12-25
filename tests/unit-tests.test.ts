import * as anchor from '@coral-xyz/anchor';
import { Program } from '@coral-xyz/anchor';
import { expect } from 'chai';
import type { DndSol } from '../target/types/dnd_sol';
import type { DiceRolling } from '../target/types/dice_rolling';

describe('dnd-sol', () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.DndSol as Program<DndSol>;
  const diceProgram = anchor.workspace.DiceRolling as Program<DiceRolling>;

  const airdrop = async (player: anchor.web3.Keypair) => {
    const sig = await provider.connection.requestAirdrop(
      player.publicKey,
      2 * anchor.web3.LAMPORTS_PER_SOL,
    );
    await provider.connection.confirmTransaction(sig);
  };

  const characterPda = (player: anchor.web3.PublicKey, name: string) =>
    anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from('character'), player.toBuffer(), Buffer.from(name)],
      program.programId,
    )[0];

  const diceRollingPda = (player: anchor.web3.PublicKey) =>
    anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from('dice_rolling'), player.toBuffer()],
      diceProgram.programId,
    )[0];

  const u32LeBytes = (value: number) => {
    const buffer = Buffer.alloc(4);
    buffer.writeUInt32LE(value, 0);
    return buffer;
  };

  const configPda = () =>
    anchor.web3.PublicKey.findProgramAddressSync([Buffer.from('config')], program.programId)[0];

  const BPF_LOADER_UPGRADEABLE = new anchor.web3.PublicKey(
    'BPFLoaderUpgradeab1e11111111111111111111111',
  );
  const programDataPda = () =>
    anchor.web3.PublicKey.findProgramAddressSync(
      [program.programId.toBuffer()],
      BPF_LOADER_UPGRADEABLE,
    )[0];

  const itemCatalogPda = (itemId: number) =>
    anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from('item'), u32LeBytes(itemId)],
      program.programId,
    )[0];

  const inventoryPda = (character: anchor.web3.PublicKey) =>
    anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from('inventory'), character.toBuffer()],
      program.programId,
    )[0];

  it('initializes the contract', async () => {
    await program.methods
      .initialize()
      .accounts({
        payer: provider.wallet.publicKey,
        programData: programDataPda(),
      })
      .rpc();
  });

  it('rejects a character with stats that are too high', async () => {
    const player = anchor.web3.Keypair.generate();
    const name = 'Cheated Character';
    await airdrop(player);

    try {
      await program.methods
        .createCharacter(name, 'Wizard', 'Elf', 8, 12, 14, 16, 10, 9)
        .accounts({
          character: characterPda(player.publicKey, name),
          player: player.publicKey,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .signers([player])
        .rpc();
      expect.fail('Expected stats-too-high rejection');
    } catch (error: any) {
      expect(error.toString()).to.include('Character stats are too high');
    }
  });

  it('rejects a character with stats that are too low', async () => {
    const player = anchor.web3.Keypair.generate();
    const name = 'Weak Character';
    await airdrop(player);

    try {
      await program.methods
        .createCharacter(name, 'Weak wacko', 'Orc', 1, 2, 1, 2, 1, 1)
        .accounts({
          character: characterPda(player.publicKey, name),
          player: player.publicKey,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .signers([player])
        .rpc();
      expect.fail('Expected stats-too-low rejection');
    } catch (error: any) {
      expect(error.toString()).to.include('Character stats are too low');
    }
  });

  it('creates a character at the player/name PDA', async () => {
    const player = anchor.web3.Keypair.generate();
    const name = 'Peaceful Character';
    const character = characterPda(player.publicKey, name);
    await airdrop(player);

    await program.methods
      .createCharacter(name, 'Wizard', 'Elf', 15, 14, 13, 11, 10, 9)
      .accounts({
        character,
        player: player.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([player])
      .rpc();

    const characterAccount = await program.account.characterAccount.fetch(character);
    expect(characterAccount.player.toString()).to.equal(player.publicKey.toString());
    expect(characterAccount.character.attributes.name).to.equal(name);
    expect(Object.keys(characterAccount.character.attributes.class)[0]).to.equal('wizard');
    expect(characterAccount.character.stats.strength).to.equal(15);
    expect(characterAccount.character.stats.dexterity).to.equal(14);
    expect(characterAccount.character.stats.constitution).to.equal(13);
    expect(characterAccount.character.stats.intelligence).to.equal(11);
    expect(characterAccount.character.stats.wisdom).to.equal(10);
    expect(characterAccount.character.stats.charisma).to.equal(9);
    expect(characterAccount.character.attributes.level).to.equal(1);
    expect(characterAccount.character.attributes.experience).to.equal(0);
    // 5e level-1 HP: Wizard d6 + con +1 (13).
    expect(characterAccount.character.stats.health).to.equal(7);
    expect(characterAccount.character.stats.hitPoints).to.equal(7);
  });

  it('initializes dice state as a player PDA', async () => {
    const player = anchor.web3.Keypair.generate();
    await airdrop(player);

    const diceRolling = diceRollingPda(player.publicKey);
    await diceProgram.methods
      .initialize()
      .accounts({
        diceRolling,
        user: player.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([player])
      .rpc();

    const diceState = await diceProgram.account.diceRollingState.fetch(diceRolling);
    expect(diceState.allowedUser.toString()).to.equal(player.publicKey.toString());
    expect(diceState.latestRollResult).to.equal(0);
    expect(diceState.successFloor).to.equal(20);
  });

  it('builds a dnd action instruction with dice CPI accounts', async () => {
    const player = anchor.web3.Keypair.generate();
    const name = 'Instruction Character';
    const character = characterPda(player.publicKey, name);
    const diceRolling = diceRollingPda(player.publicKey);

    const ix = await program.methods
      .doAction(20, 15, 2)
      .accounts({
        player: player.publicKey,
        character,
        diceRollingState: diceRolling,
        randomnessAccountData: anchor.web3.Keypair.generate().publicKey,
        diceRollingProgram: diceProgram.programId,
      })
      .instruction();

    expect(ix.programId.toString()).to.equal(program.programId.toString());
    expect(ix.keys.map((key) => key.pubkey.toString())).to.include(diceRolling.toString());
  });

  describe('inventory and item catalog', () => {
    const defaultEffect = {
      damageBonus: 0,
      armorBonus: 0,
      statModifierTarget: { none: {} },
      statModifierAmount: 0,
      healAmount: 0,
    };

    const createCharacterWithInventory = async (name: string) => {
      const player = anchor.web3.Keypair.generate();
      await airdrop(player);
      const character = characterPda(player.publicKey, name);

      await program.methods
        .createCharacter(name, 'Warrior', 'Human', 2, 2, 2, 2, 1, 1)
        .accounts({
          character,
          player: player.publicKey,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .signers([player])
        .rpc();

      const inventory = inventoryPda(character);
      await program.methods
        .initializeInventory()
        .accounts({
          player: player.publicKey,
          character,
          inventory,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .signers([player])
        .rpc();

      return { player, character, inventory };
    };

    const upsertCatalogItem = async (
      itemId: number,
      name: string,
      category: Record<string, Record<string, never>>,
      effect: Partial<typeof defaultEffect> = {},
    ) => {
      const itemCatalog = itemCatalogPda(itemId);
      await program.methods
        .upsertItemCatalog(
          itemId,
          name,
          'A test item used in unit tests.',
          category,
          { ...defaultEffect, ...effect },
          true,
        )
        .accounts({
          authority: provider.wallet.publicKey,
          config: configPda(),
          itemCatalog,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();
      return itemCatalog;
    };

    const grantItem = async (
      itemId: number,
      quantity: number,
      inventory: anchor.web3.PublicKey,
    ) => {
      await program.methods
        .grantItem(itemId, quantity)
        .accounts({
          authority: provider.wallet.publicKey,
          config: configPda(),
          itemCatalog: itemCatalogPda(itemId),
          inventory,
        })
        .rpc();
    };

    it('derives inventory and item catalog PDAs deterministically and stores catalog fields', async () => {
      const { character } = await createCharacterWithInventory('PDA Tester');
      const inventory = inventoryPda(character);
      const inventoryAccount = await program.account.inventoryAccount.fetch(inventory);
      expect(inventoryAccount.character.toString()).to.equal(character.toString());
      expect(inventoryAccount.player.toString()).to.not.be.empty;

      const itemId = 9001;
      const itemCatalog = await upsertCatalogItem(itemId, 'Test Dagger', { weapon: {} });
      expect(itemCatalog.toString()).to.equal(itemCatalogPda(itemId).toString());

      const catalogAccount = await program.account.itemCatalogAccount.fetch(itemCatalog);
      expect(catalogAccount.itemId).to.equal(itemId);
      expect(catalogAccount.name).to.equal('Test Dagger');
      expect(Object.keys(catalogAccount.category)[0]).to.equal('weapon');
      expect(catalogAccount.isActive).to.equal(true);
    });

    it('rejects upsert_item_catalog from a non-admin signer', async () => {
      const impostor = anchor.web3.Keypair.generate();
      await airdrop(impostor);
      const itemId = 9002;

      try {
        await program.methods
          .upsertItemCatalog(itemId, 'Fake Item', 'lore', { commodity: {} }, defaultEffect, true)
          .accounts({
            authority: impostor.publicKey,
            config: configPda(),
            itemCatalog: itemCatalogPda(itemId),
            systemProgram: anchor.web3.SystemProgram.programId,
          })
          .signers([impostor])
          .rpc();
        expect.fail('Expected non-admin rejection');
      } catch (error: any) {
        expect(error.toString()).to.include('Not authorized to perform this action');
      }
    });

    it('rejects grant_item when a player attempts to self-grant', async () => {
      const { player, inventory } = await createCharacterWithInventory('Self Granter');
      const itemId = 9003;
      await upsertCatalogItem(itemId, 'Gold Coins', { commodity: {} });

      try {
        await program.methods
          .grantItem(itemId, 5)
          .accounts({
            authority: player.publicKey,
            config: configPda(),
            itemCatalog: itemCatalogPda(itemId),
            inventory,
          })
          .signers([player])
          .rpc();
        expect.fail('Expected self-grant rejection');
      } catch (error: any) {
        expect(error.toString()).to.include('Not authorized to perform this action');
      }
    });

    it('increments and decrements stackable item quantity via grant and use', async () => {
      const { player, character, inventory } = await createCharacterWithInventory('Herb User');
      const itemId = 9004;
      await upsertCatalogItem(itemId, 'Healing Herbs', { consumable: {} }, { healAmount: 3 });

      await grantItem(itemId, 2, inventory);

      let inventoryAccount = await program.account.inventoryAccount.fetch(inventory);
      let stack = inventoryAccount.stacks.find((slot: any) => slot.itemId === itemId);
      expect(stack.quantity).to.equal(2);

      await program.methods
        .useItem(itemId, 1)
        .accounts({
          player: player.publicKey,
          character,
          inventory,
          itemCatalog: itemCatalogPda(itemId),
        })
        .signers([player])
        .rpc();

      inventoryAccount = await program.account.inventoryAccount.fetch(inventory);
      stack = inventoryAccount.stacks.find((slot: any) => slot.itemId === itemId);
      expect(stack.quantity).to.equal(1);

      try {
        await program.methods
          .useItem(itemId, 10)
          .accounts({
            player: player.publicKey,
            character,
            inventory,
            itemCatalog: itemCatalogPda(itemId),
          })
          .signers([player])
          .rpc();
        expect.fail('Expected insufficient quantity rejection');
      } catch (error: any) {
        expect(error.toString()).to.include('Not enough quantity of this item');
      }
    });

    it('equips and unequips gear, rejecting occupied slots and unowned items', async () => {
      const { player, character, inventory } = await createCharacterWithInventory('Gear Wearer');
      const swordId = 9005;
      const daggerId = 9006;
      const shieldId = 9007;
      await upsertCatalogItem(swordId, 'Iron Sword', { weapon: {} }, { damageBonus: 2 });
      await upsertCatalogItem(daggerId, 'Rusty Dagger', { weapon: {} }, { damageBonus: 1 });
      await upsertCatalogItem(shieldId, 'Wooden Shield', { armor: {} }, { armorBonus: 2 });

      await grantItem(swordId, 1, inventory);
      await grantItem(daggerId, 1, inventory);
      await grantItem(shieldId, 1, inventory);

      const equip = (itemId: number) =>
        program.methods
          .equipItem(itemId)
          .accounts({
            player: player.publicKey,
            character,
            inventory,
            itemCatalog: itemCatalogPda(itemId),
          })
          .signers([player])
          .rpc();

      await equip(swordId);

      let inventoryAccount = await program.account.inventoryAccount.fetch(inventory);
      let swordSlot = inventoryAccount.uniques.find((slot: any) => slot.itemId === swordId);
      expect(swordSlot.equipped).to.equal(true);

      try {
        await equip(daggerId);
        expect.fail('Expected occupied weapon slot rejection');
      } catch (error: any) {
        expect(error.toString()).to.include('An item is already equipped in this slot');
      }

      const stranger = await createCharacterWithInventory('Someone Else');
      try {
        await program.methods
          .equipItem(shieldId)
          .accounts({
            player: stranger.player.publicKey,
            character: stranger.character,
            inventory: stranger.inventory,
            itemCatalog: itemCatalogPda(shieldId),
          })
          .signers([stranger.player])
          .rpc();
        expect.fail('Expected unowned item rejection');
      } catch (error: any) {
        expect(error.toString()).to.include('Item not found in inventory');
      }

      await equip(shieldId);
      inventoryAccount = await program.account.inventoryAccount.fetch(inventory);
      const shieldSlot = inventoryAccount.uniques.find((slot: any) => slot.itemId === shieldId);
      expect(shieldSlot.equipped).to.equal(true);

      await program.methods
        .unequipItem(swordId)
        .accounts({
          player: player.publicKey,
          character,
          inventory,
        })
        .signers([player])
        .rpc();

      inventoryAccount = await program.account.inventoryAccount.fetch(inventory);
      swordSlot = inventoryAccount.uniques.find((slot: any) => slot.itemId === swordId);
      expect(swordSlot.equipped).to.equal(false);

      await equip(daggerId);
      inventoryAccount = await program.account.inventoryAccount.fetch(inventory);
      const daggerSlot = inventoryAccount.uniques.find((slot: any) => slot.itemId === daggerId);
      expect(daggerSlot.equipped).to.equal(true);
    });

    // Design decision: equipped unique items are locked from transfer_item until
    // unequipped, so gear currently in use can't be yanked out from under a character.
    it('transfers items between characters and enforces ownership rules', async () => {
      const sender = await createCharacterWithInventory('Trader One');
      const receiver = await createCharacterWithInventory('Trader Two');
      const coinId = 9008;
      const swordId = 9009;

      await upsertCatalogItem(coinId, 'Gold Coins', { commodity: {} });
      await upsertCatalogItem(swordId, 'Trade Sword', { weapon: {} });

      await grantItem(coinId, 10, sender.inventory);
      await grantItem(swordId, 1, sender.inventory);

      const transfer = (itemId: number, quantity: number) =>
        program.methods
          .transferItem(itemId, quantity)
          .accounts({
            player: sender.player.publicKey,
            fromCharacter: sender.character,
            fromInventory: sender.inventory,
            toCharacter: receiver.character,
            toInventory: receiver.inventory,
            itemCatalog: itemCatalogPda(itemId),
          })
          .signers([sender.player])
          .rpc();

      await transfer(coinId, 4);

      const senderInventory = await program.account.inventoryAccount.fetch(sender.inventory);
      const receiverInventory = await program.account.inventoryAccount.fetch(receiver.inventory);
      expect(
        senderInventory.stacks.find((slot: any) => slot.itemId === coinId).quantity,
      ).to.equal(6);
      expect(
        receiverInventory.stacks.find((slot: any) => slot.itemId === coinId).quantity,
      ).to.equal(4);

      try {
        await transfer(coinId, 100);
        expect.fail('Expected insufficient quantity rejection');
      } catch (error: any) {
        expect(error.toString()).to.include('Not enough quantity of this item');
      }

      await program.methods
        .equipItem(swordId)
        .accounts({
          player: sender.player.publicKey,
          character: sender.character,
          inventory: sender.inventory,
          itemCatalog: itemCatalogPda(swordId),
        })
        .signers([sender.player])
        .rpc();

      try {
        await transfer(swordId, 1);
        expect.fail('Expected equipped item transfer rejection');
      } catch (error: any) {
        expect(error.toString()).to.include('Cannot transfer an equipped item');
      }
    });
  });
});
