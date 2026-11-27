import {expect} from 'chai';
import {MockResponse} from './HttpMocks';
import {RouteTestScaffolding} from './RouteTestScaffolding';
import {restoreTestDatabase, setTestDatabase} from '../testing/setup';
import {LastGameModel} from '@/common/models/LastGameModel';
import {IDatabase} from '@/server/database/IDatabase';
import {ApiLastGames} from '@/server/routes/ApiLastGames';

describe('ApiLastGames', () => {
  let res: MockResponse;
  let scaffolding: RouteTestScaffolding;

  beforeEach(() => {
    scaffolding = new RouteTestScaffolding();
    scaffolding.url = '/api/lastgames';
    res = new MockResponse();
  });

  afterEach(() => {
    restoreTestDatabase();
  });

  it('serves the completed games without a server id', async () => {
    const games: Array<LastGameModel> = [{
      viewId: 's-one',
      completedTimeMs: 1_700_000_000_000,
      generations: 12,
      players: [
        {name: 'Alice', color: 'blue', corporations: ['Tharsis Republic'], score: 80},
        {name: 'Bob', color: 'red', corporations: ['Ecoline'], score: 72},
      ],
    }];
    setTestDatabase({
      getCompletedGames: () => Promise.resolve(games),
    } as Partial<IDatabase> as IDatabase);

    await scaffolding.get(ApiLastGames.INSTANCE, res);

    expect(res.statusCode).eq(200);
    expect(JSON.parse(res.content)).deep.eq(games);
  });

  it('asks for the 50 most recent games', async () => {
    let requested = 0;
    setTestDatabase({
      getCompletedGames: (limit: number) => {
        requested = limit;
        return Promise.resolve([]);
      },
    } as Partial<IDatabase> as IDatabase);

    await scaffolding.get(ApiLastGames.INSTANCE, res);

    expect(requested).eq(50);
  });

  it('serves an empty list when the database cannot list completed games', async () => {
    setTestDatabase({} as Partial<IDatabase> as IDatabase);

    await scaffolding.get(ApiLastGames.INSTANCE, res);

    expect(res.statusCode).eq(200);
    expect(res.content).eq('[]');
  });
});
