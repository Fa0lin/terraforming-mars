<template>
  <div id="last-games" class="last-games-container">
    <h1><HomeLink>{{ APP_NAME }} — Last games</HomeLink></h1>
    <p v-if="status === 'loading'" class="last-games-status" v-i18n>Loading...</p>
    <p v-else-if="status === 'error'" class="last-games-status last-games-status--error" v-i18n>Could not load the list of games.</p>
    <p v-else-if="games.length === 0" class="last-games-status last-games-status--empty" v-i18n>No multiplayer game has been completed yet.</p>
    <div v-else class="last-games-scroll">
      <table class="last-games-table">
        <thead>
          <tr>
            <th v-i18n>Completed on</th>
            <th v-i18n>Generations</th>
            <th v-i18n>Player</th>
            <th v-i18n>Corporations</th>
            <th v-i18n>Final score</th>
            <th></th>
          </tr>
        </thead>
        <tbody v-for="game in games" :key="game.viewId" class="last-games-game">
          <tr v-for="(player, idx) in game.players" :key="player.color" :class="{'last-games-winner': idx === 0}">
            <td v-if="idx === 0" :rowspan="game.players.length">
              <time :datetime="isoDate(game)">{{ displayDate(game) }}</time>
            </td>
            <td v-if="idx === 0" :rowspan="game.players.length" class="last-games-generations">{{ game.generations }}</td>
            <td><span class="last-games-player" :class="playerColorClass(player.color, 'bg')">{{ player.name }}</span></td>
            <td>
              <span v-for="corporation in player.corporations" :key="corporation" class="last-games-corporation" v-i18n>{{ corporation }}</span>
            </td>
            <td class="last-games-score">{{ player.score }}</td>
            <td v-if="idx === 0" :rowspan="game.players.length">
              <a class="last-games-results" :href="resultsUrl(game)" v-i18n>View results</a>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
// The finished multiplayer games of this server, newest first, each linking to its results page.
import {onMounted, ref} from 'vue';
import HomeLink from '@/client/components/common/HomeLink.vue';
import {gameLocaleToIntlLocale} from '@/client/utils/LocaleUtils';
import {getPreferences} from '@/client/utils/PreferencesManager';
import {setDocumentTitle} from '@/client/utils/documentTitle';
import {paths} from '@/common/app/paths';
import {APP_NAME} from '@/common/constants';
import {LastGameModel} from '@/common/models/LastGameModel';
import {playerColorClass} from '@/common/utils/utils';

type Status = 'loading' | 'error' | 'done';

const status = ref<Status>('loading');
const games = ref<Array<LastGameModel>>([]);

function isoDate(game: LastGameModel): string {
  return new Date(game.completedTimeMs).toISOString();
}

function displayDate(game: LastGameModel): string {
  const locale = gameLocaleToIntlLocale(getPreferences().lang);
  return new Intl.DateTimeFormat(locale, {dateStyle: 'medium'}).format(new Date(game.completedTimeMs));
}

function resultsUrl(game: LastGameModel): string {
  return `${paths.THE_END}?id=${game.viewId}`;
}

onMounted(async () => {
  setDocumentTitle('Last games');
  try {
    const response = await fetch(paths.API_LAST_GAMES);
    if (!response.ok) {
      throw new Error(`Unexpected response: ${response.status}`);
    }
    games.value = await response.json();
    status.value = 'done';
  } catch (err) {
    console.error(err);
    status.value = 'error';
  }
});
</script>

<style scoped lang="less">
.last-games-container {
  padding: 0 24px 60px;
}

// A narrow screen scrolls the table sideways instead of cutting it off.
.last-games-scroll {
  overflow-x: auto;
}

.last-games-table {
  border-collapse: collapse;
  margin-top: 16px;
  font-size: 18px;

  th,
  td {
    padding: 6px 12px;
    text-align: left;
    vertical-align: middle;
    white-space: nowrap;
  }

  th {
    border-bottom: 2px solid #777;
  }
}

.last-games-game {
  border-bottom: 1px solid #555;
}

.last-games-player {
  padding: 2px 8px;
  border-radius: 4px;
  text-shadow: 1px 1px 1px #212121, -1px -1px 2px #666;
}

.last-games-corporation + .last-games-corporation::before {
  content: ' + ';
}

.last-games-table .last-games-generations,
.last-games-table .last-games-score {
  text-align: right;
}

.last-games-winner {
  font-weight: bold;

  .last-games-score::after {
    content: ' 🏆';
  }
}

.last-games-status--error {
  color: #ff8a80;
}
</style>
