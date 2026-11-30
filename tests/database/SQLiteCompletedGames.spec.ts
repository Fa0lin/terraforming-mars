import {expect} from 'chai';
import {TestPlayer} from '../TestPlayer';
import {InMemoryDatabase} from '../testing/InMemoryDatabase';
import {GameId, SpectatorId} from '@/common/Types';
import {Game} from '@/server/Game';
import {Score} from '@/server/IGame';
import {MetricsDelegate} from '@/server/database/MetricsDelegate';
import {IN_MEMORY_SQLITE_PATH, SQLite} from '@/server/database/SQLite';

class TestSQLite extends SQLite {
  constructor() {
    super(IN_MEMORY_SQLITE_PATH, true);
  }

  /** Pretends every save of `gameId` was written at `seconds` since the epoch. */
  public setSaveTime(gameId: GameId, seconds: number, saveId?: number) {
    if (saveId === undefined) {
      this.db.prepare('UPDATE games SET created_time = ? WHERE game_id = ?').run(seconds, gameId);
    } else {
      this.db.prepare('UPDATE games SET created_time = ? WHERE game_id = ? AND save_id = ?').run(seconds, gameId, saveId);
    }
  }

  public removeSpectatorId(gameId: GameId) {
    this.db.prepare('UPDATE games SET game = json_remove(game, \'$.spectatorId\') WHERE game_id = ?').run(gameId);
  }
}

describe('SQLite.getCompletedGames', () => {
  let db: TestSQLite;
  let alice: TestPlayer;
  let bob: TestPlayer;

  beforeEach(async () => {
    db = new TestSQLite();
    await db.initialize();
    alice = TestPlayer.BLUE.newPlayer({name: 'Alice'});
    bob = TestPlayer.RED.newPlayer({name: 'Bob'});
  });

  /** Saves a game twice, as a played game has at least a first and a last save. */
  async function saveGame(gameId: GameId, players: Array<TestPlayer>, spectatorId: SpectatorId = 's-spectator'): Promise<Game> {
    const game = Game.newInstance(gameId, players, players[0].id, spectatorId);
    await db.saveGame(game);
    await db.saveGame(game);
    return game;
  }

  /** Saves a game and records its results, the way the server does when a game ends. */
  async function saveCompletedGame(
    gameId: GameId,
    players: Array<TestPlayer>,
    scores: Array<Score>,
    opts: {generations?: number, completedAtSeconds?: number, spectatorId?: SpectatorId} = {}): Promise<Game> {
    const game = await saveGame(gameId, players, opts.spectatorId);
    db.saveGameResults(game.id, players.length, opts.generations ?? 10, game.gameOptions, scores);
    if (opts.completedAtSeconds !== undefined) {
      db.setSaveTime(gameId, opts.completedAtSeconds);
    }
    return game;
  }

  it('is empty when no game was completed', async () => {
    expect(await db.getCompletedGames(50)).deep.eq([]);
  });

  it('describes a completed game', async () => {
    await saveCompletedGame(
      'g-one',
      [alice, bob],
      [{corporation: 'Tharsis Republic', playerScore: 80}, {corporation: 'Ecoline', playerScore: 72}],
      {generations: 12, completedAtSeconds: 1_700_000_000, spectatorId: 's-one'});

    expect(await db.getCompletedGames(50)).deep.eq([{
      viewId: 's-one',
      completedTimeMs: 1_700_000_000_000,
      generations: 12,
      players: [
        {name: 'Alice', color: 'blue', corporations: ['Tharsis Republic'], score: 80},
        {name: 'Bob', color: 'red', corporations: ['Ecoline'], score: 72},
      ],
    }]);
  });

  it('lists the winner first, whatever the seating order', async () => {
    await saveCompletedGame('g-one', [alice, bob], [{corporation: 'Helion', playerScore: 60}, {corporation: 'Ecoline', playerScore: 95}]);

    const [game] = await db.getCompletedGames(50);

    expect(game.players.map((player) => player.name)).deep.eq(['Bob', 'Alice']);
    expect(game.players.map((player) => player.score)).deep.eq([95, 60]);
    expect(game.players.map((player) => player.corporations)).deep.eq([['Ecoline'], ['Helion']]);
  });

  it('breaks a tied score by M€', async () => {
    alice.megaCredits = 3;
    bob.megaCredits = 20;
    await saveCompletedGame('g-one', [alice, bob], [{corporation: 'Helion', playerScore: 70}, {corporation: 'Ecoline', playerScore: 70}]);

    const [game] = await db.getCompletedGames(50);

    expect(game.players.map((player) => player.name)).deep.eq(['Bob', 'Alice']);
  });

  it('lists every corporation of a player who merged', async () => {
    await saveCompletedGame('g-one', [alice, bob], [{corporation: 'Helion|Ecoline', playerScore: 70}, {corporation: 'Teractor', playerScore: 60}]);

    const [game] = await db.getCompletedGames(50);

    expect(game.players[0].corporations).deep.eq(['Helion', 'Ecoline']);
  });

  it('leaves out solo games', async () => {
    await saveCompletedGame('g-solo', [alice], [{corporation: 'Helion', playerScore: 70}]);

    expect(await db.getCompletedGames(50)).deep.eq([]);
  });

  it('leaves out games still in progress', async () => {
    await saveGame('g-running', [alice, bob]);

    expect(await db.getCompletedGames(50)).deep.eq([]);
  });

  it('lists the newest game first, up to the limit', async () => {
    const scores = [{corporation: 'Helion', playerScore: 70}, {corporation: 'Ecoline', playerScore: 60}];
    await saveCompletedGame('g-old', [alice, bob], scores, {completedAtSeconds: 1000, spectatorId: 's-old'});
    await saveCompletedGame(
      'g-new',
      [TestPlayer.GREEN.newPlayer({name: 'Carol'}), TestPlayer.YELLOW.newPlayer({name: 'Dave'})],
      scores,
      {completedAtSeconds: 3000, spectatorId: 's-new'});
    await saveCompletedGame(
      'g-mid',
      [TestPlayer.BLACK.newPlayer({name: 'Erin'}), TestPlayer.PURPLE.newPlayer({name: 'Frank'})],
      scores,
      {completedAtSeconds: 2000, spectatorId: 's-mid'});

    expect((await db.getCompletedGames(50)).map((game) => game.viewId)).deep.eq(['s-new', 's-mid', 's-old']);
    expect((await db.getCompletedGames(2)).map((game) => game.viewId)).deep.eq(['s-new', 's-mid']);
  });

  it('dates a game by its last save, not its first', async () => {
    await saveCompletedGame('g-one', [alice, bob], [{corporation: 'Helion', playerScore: 70}, {corporation: 'Ecoline', playerScore: 60}]);
    db.setSaveTime('g-one', 1000, 0);
    db.setSaveTime('g-one', 5000, 1);

    const [game] = await db.getCompletedGames(50);

    expect(game.completedTimeMs).eq(5_000_000);
  });

  it('links through a player when the game has no spectator', async () => {
    await saveCompletedGame('g-one', [alice, bob], [{corporation: 'Helion', playerScore: 70}, {corporation: 'Ecoline', playerScore: 60}]);
    db.removeSpectatorId('g-one');

    const [game] = await db.getCompletedGames(50);

    expect(game.viewId).eq(alice.id);
  });
});

describe('MetricsDelegate.getCompletedGames', () => {
  it('is empty when the database cannot list completed games', async () => {
    const delegate = new MetricsDelegate(new InMemoryDatabase());

    expect(await delegate.getCompletedGames(50)).deep.eq([]);
  });
});
