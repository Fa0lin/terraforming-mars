import {flushPromises, mount} from '@vue/test-utils';
import {expect} from 'chai';
import {globalConfig} from './getLocalVue';
import LastGames from '@/client/components/LastGames.vue';
import {LastGameModel} from '@/common/models/LastGameModel';

const GAMES: Array<LastGameModel> = [
  {
    viewId: 's-new',
    completedTimeMs: Date.UTC(2026, 10, 27, 12, 0, 0),
    generations: 12,
    players: [
      {name: 'Alice', color: 'blue', corporations: ['Tharsis Republic'], score: 95},
      {name: 'Bob', color: 'red', corporations: ['Helion', 'Ecoline'], score: 80},
    ],
  },
  {
    viewId: 's-old',
    completedTimeMs: Date.UTC(2026, 9, 3, 12, 0, 0),
    generations: 9,
    players: [
      {name: 'Carol', color: 'green', corporations: ['Teractor'], score: 71},
      {name: 'Dave', color: 'yellow', corporations: ['Inventrix'], score: 70},
      {name: 'Erin', color: 'black', corporations: ['PhoboLog'], score: 55},
    ],
  },
];

describe('LastGames', () => {
  let originalFetch: typeof global.fetch;
  let originalConsoleError: typeof console.error;
  let originalTitle: string;
  let fetchedUrls: Array<string>;

  function respondWith(response: Partial<Response>) {
    global.fetch = (url) => {
      fetchedUrls.push(String(url));
      return Promise.resolve(response as Response);
    };
  }

  function respondWithGames(games: Array<LastGameModel>) {
    respondWith({ok: true, json: () => Promise.resolve(games)});
  }

  async function mountAndLoad() {
    const wrapper = mount(LastGames, {...globalConfig});
    await flushPromises();
    return wrapper;
  }

  beforeEach(() => {
    originalFetch = global.fetch;
    originalConsoleError = console.error;
    originalTitle = document.title;
    fetchedUrls = [];
  });

  afterEach(() => {
    global.fetch = originalFetch;
    console.error = originalConsoleError;
    document.title = originalTitle;
  });

  it('says it is loading until the games arrive', async () => {
    respondWithGames(GAMES);
    const wrapper = mount(LastGames, {...globalConfig});

    expect(wrapper.find('.last-games-status').text()).eq('Loading...');
    expect(wrapper.find('table').exists()).is.false;

    await flushPromises();

    expect(wrapper.find('.last-games-status').exists()).is.false;
    expect(wrapper.find('table').exists()).is.true;
  });

  it('asks the server for the last games', async () => {
    respondWithGames(GAMES);

    await mountAndLoad();

    expect(fetchedUrls).deep.eq(['api/lastgames']);
  });

  it('shows one block per game and one row per player', async () => {
    respondWithGames(GAMES);

    const wrapper = await mountAndLoad();

    const games = wrapper.findAll('tbody.last-games-game');
    expect(games).has.length(2);
    expect(games[0].findAll('tr')).has.length(2);
    expect(games[1].findAll('tr')).has.length(3);
  });

  it('shows each player\'s name, color, corporations and score', async () => {
    respondWithGames(GAMES);

    const wrapper = await mountAndLoad();

    const rows = wrapper.findAll('tbody.last-games-game')[0].findAll('tr');
    expect(rows[0].find('.last-games-player').text()).eq('Alice');
    expect(rows[0].find('.last-games-player').classes()).includes('player-bg-color-blue');
    expect(rows[0].findAll('.last-games-corporation').map((corporation) => corporation.text())).deep.eq(['Tharsis Republic']);
    expect(rows[0].find('.last-games-score').text()).eq('95');

    expect(rows[1].find('.last-games-player').text()).eq('Bob');
    expect(rows[1].find('.last-games-player').classes()).includes('player-bg-color-red');
    expect(rows[1].findAll('.last-games-corporation').map((corporation) => corporation.text())).deep.eq(['Helion', 'Ecoline']);
    expect(rows[1].find('.last-games-score').text()).eq('80');
  });

  it('highlights only the first player of each game as the winner', async () => {
    respondWithGames(GAMES);

    const wrapper = await mountAndLoad();

    const winners = wrapper.findAll('tr.last-games-winner');
    expect(winners.map((winner) => winner.find('.last-games-player').text())).deep.eq(['Alice', 'Carol']);
  });

  it('shows the date and generations once per game', async () => {
    respondWithGames(GAMES);

    const wrapper = await mountAndLoad();

    const times = wrapper.findAll('time');
    expect(times.map((time) => time.attributes('datetime'))).deep.eq(['2026-11-27T12:00:00.000Z', '2026-10-03T12:00:00.000Z']);
    expect(times[0].text()).includes('2026');
    expect(wrapper.findAll('.last-games-generations').map((cell) => cell.text())).deep.eq(['12', '9']);
    // These cells span all of the game's player rows.
    expect(wrapper.findAll('.last-games-generations').map((cell) => cell.attributes('rowspan'))).deep.eq(['2', '3']);
  });

  it('links each game to its results page', async () => {
    respondWithGames(GAMES);

    const wrapper = await mountAndLoad();

    const links = wrapper.findAll('a.last-games-results');
    expect(links.map((link) => link.attributes('href'))).deep.eq(['the-end?id=s-new', 'the-end?id=s-old']);
  });

  it('says so when no game has been completed', async () => {
    respondWithGames([]);

    const wrapper = await mountAndLoad();

    expect(wrapper.find('.last-games-status--empty').text()).eq('No multiplayer game has been completed yet.');
    expect(wrapper.find('table').exists()).is.false;
  });

  it('reports an error when the server refuses', async () => {
    console.error = () => {};
    respondWith({ok: false, status: 500});

    const wrapper = await mountAndLoad();

    expect(wrapper.find('.last-games-status--error').text()).eq('Could not load the list of games.');
    expect(wrapper.find('table').exists()).is.false;
  });

  it('reports an error when the server cannot be reached', async () => {
    console.error = () => {};
    global.fetch = () => Promise.reject(new Error('offline'));

    const wrapper = await mountAndLoad();

    expect(wrapper.find('.last-games-status--error').exists()).is.true;
  });

  it('links its title back to the start screen', async () => {
    respondWithGames(GAMES);

    const wrapper = await mountAndLoad();

    expect(wrapper.find('h1 a').attributes('href')).eq('.');
    expect(wrapper.find('h1').text()).includes('Last games');
  });
});
