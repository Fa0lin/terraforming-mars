import {shallowMount} from '@vue/test-utils';
import {expect} from 'chai';
import {globalConfig} from './getLocalVue';
import StartScreen from '@/client/components/StartScreen.vue';

describe('StartScreen links', () => {
  function buttons() {
    const wrapper = shallowMount(StartScreen, {...globalConfig});
    return wrapper.findAll('a.start-screen-link');
  }

  it('links to the last games, right after the new game button', () => {
    const hrefs = buttons().map((button) => button.attributes('href'));

    expect(hrefs.slice(0, 2)).deep.eq(['new-game', 'last-games']);
  });

  it('has no Discord button', () => {
    for (const button of buttons()) {
      expect(button.text().toLowerCase()).not.includes('discord');
      expect(button.attributes('href')).not.includes('discord');
    }
  });

  it('has no more buttons than the styles have planet pictures for', () => {
    // StartScreen.vue positions the picture of the first 7 buttons. Raise that number along with this one.
    expect(buttons().length).is.at.most(7);
  });
});
