import {expect} from 'chai';
import {testGame} from './TestGame';
import {TestPlayer} from './TestPlayer';
import {doWait} from './TestingUtils';
import {assertSelectStandardProject} from './assertions';
import {cast} from '@/common/utils/utils';
import {CardName} from '@/common/cards/CardName';
import {Phase} from '@/common/Phase';
import {Game} from '@/server/Game';
import {IGame} from '@/server/IGame';
import {IPlayer} from '@/server/IPlayer';
import {SerializedGame} from '@/server/SerializedGame';
import {OrOptions} from '@/server/inputs/OrOptions';
import {SelectCard} from '@/server/inputs/SelectCard';
import {SelectStandardProjectToPlay} from '@/server/inputs/SelectStandardProjectToPlay';
import {UndoActionOption} from '@/server/inputs/UndoActionOption';
import {AICentral} from '@/server/cards/base/AICentral';
import {Asimov} from '@/server/cards/ceos/Asimov';
import {Maria} from '@/server/cards/ceos/Maria';
import {PoliticalUprising} from '@/server/cards/community/PoliticalUprising';
import {UnderworldExpansion} from '@/server/underworld/UnderworldExpansion';

/** True when the actions menu `player` is looking at includes "Undo last action". */
function undoIsOffered(player: IPlayer): boolean {
  const orOptions = cast(player.getWaitingFor(), OrOptions);
  return orOptions.options.some((option) => option instanceof UndoActionOption);
}

/** Takes a whole action through the actions menu: the Power Plant standard project, which reveals nothing. */
function takeHarmlessAction(player: TestPlayer) {
  doWait(player, OrOptions, (orOptions) => {
    const standardProjects = cast(
      orOptions.options.find((option) => option instanceof SelectStandardProjectToPlay),
      SelectStandardProjectToPlay);
    assertSelectStandardProject(standardProjects, player, CardName.POWER_PLANT_STANDARD_PROJECT);
  });
}

/** Takes a whole action through the actions menu: the action of AI Central, which draws 2 cards. */
function takeDrawingAction(player: TestPlayer, aiCentral: AICentral) {
  doWait(player, OrOptions, (orOptions) => {
    const cardActions = cast(
      orOptions.options.find((option) => option.title === 'Perform an action from a played card'),
      SelectCard<AICentral>);
    cardActions.cb([aiCentral]);
  });
}

describe('Undo after hidden information is revealed', () => {
  let game: IGame;
  let player: TestPlayer;
  let aiCentral: AICentral;
  /** Every snapshot the game saved, oldest first. */
  let saves: Array<SerializedGame>;

  function lastSave(): SerializedGame {
    return saves[saves.length - 1];
  }

  /** Reloads `save` the way the server does for an undo or a restart, and returns that game's copy of `player`. */
  function restore(save: SerializedGame): IPlayer {
    return Game.deserialize(save).getPlayerById(player.id);
  }

  beforeEach(() => {
    [game, player] = testGame(2, {undoOption: true});
    // A restored game in generation 1 would go back to initial card selection.
    game.generation = 2;
    game.phase = Phase.ACTION;
    player.megaCredits = 100;
    // Enough actions that the turn does not end during a test.
    player.availableActionsThisRound = 5;
    aiCentral = new AICentral();
    player.playedCards.push(aiCentral);

    saves = [];
    game.save = () => {
      saves.push(game.serialize());
    };
  });

  describe('in the actions menu', () => {
    it('is offered after an action that reveals nothing', () => {
      player.takeAction();
      expect(undoIsOffered(player)).is.false; // Nothing to undo yet.

      takeHarmlessAction(player);

      expect(undoIsOffered(player)).is.true;
    });

    it('is not offered after an action that draws cards', () => {
      player.takeAction();

      takeDrawingAction(player, aiCentral);

      expect(player.cardsInHand).has.length(2);
      expect(undoIsOffered(player)).is.false;
    });

    it('is offered again after the next action that reveals nothing', () => {
      player.takeAction();
      takeDrawingAction(player, aiCentral);
      expect(undoIsOffered(player)).is.false;

      takeHarmlessAction(player);

      expect(undoIsOffered(player)).is.true;
    });

    it('is not offered when the undo option is off', () => {
      game.gameOptions.undoOption = false;
      player.takeAction();

      takeHarmlessAction(player);

      expect(undoIsOffered(player)).is.false;
    });
  });

  describe('across save and restore', () => {
    it('stays blocked when the game saved after a draw is restored', () => {
      player.takeAction();
      takeDrawingAction(player, aiCentral);

      const restoredPlayer = restore(lastSave());

      expect(restoredPlayer.actionsTakenThisRound).eq(1);
      expect(undoIsOffered(restoredPlayer)).is.false;
    });

    it('cannot cross a draw by undoing the action after it', () => {
      player.takeAction();
      takeDrawingAction(player, aiCentral);
      // Undoing the harmless action goes back to this save.
      const beforeHarmlessAction = lastSave();
      takeHarmlessAction(player);
      expect(undoIsOffered(player)).is.true;

      const restoredPlayer = restore(beforeHarmlessAction);

      expect(restoredPlayer.cardsInHand).has.length(2);
      expect(undoIsOffered(restoredPlayer)).is.false;
    });

    it('is still offered when the game saved after a harmless action is restored', () => {
      player.takeAction();
      takeHarmlessAction(player);

      const restoredPlayer = restore(lastSave());

      expect(undoIsOffered(restoredPlayer)).is.true;
    });

    it('is offered for a save made before this feature existed', () => {
      player.takeAction();
      takeDrawingAction(player, aiCentral);
      const legacySave = lastSave();
      delete legacySave.undoBlocked;

      const restoredPlayer = restore(legacySave);

      expect(undoIsOffered(restoredPlayer)).is.true;
    });
  });

  describe('is blocked by', () => {
    it('drawing from any deck', () => {
      [game] = testGame(2, {expansions: {prelude: true, ceo: true}});

      for (const deck of [game.projectDeck, game.corporationDeck, game.preludeDeck, game.ceoDeck]) {
        game.undoBlocked = false;
        deck.drawOrThrow(game);
        expect(game.undoBlocked).is.true;
      }
    });

    it('drawing an underground token (Underworld)', () => {
      [game] = testGame(2, {expansions: {underworld: true}});
      game.undoBlocked = false;

      UnderworldExpansion.drawExcavationToken(game);

      expect(game.undoBlocked).is.true;
    });

    it('Maria picking colony tiles at random (CEOs)', () => {
      [game, player] = testGame(2, {expansions: {ceo: true, colonies: true}});
      game.undoBlocked = false;

      new Maria().action(player);

      expect(game.undoBlocked).is.true;
    });

    it('Asimov picking awards at random (CEOs)', () => {
      [game, player] = testGame(2);
      game.undoBlocked = false;

      new Asimov().action(player);

      expect(game.undoBlocked).is.true;
    });

    it('Political Uprising searching the deck (community)', () => {
      [game, player] = testGame(2, {expansions: {turmoil: true}});
      game.undoBlocked = false;

      new PoliticalUprising().play(player);

      expect(game.undoBlocked).is.true;
    });
  });
});
