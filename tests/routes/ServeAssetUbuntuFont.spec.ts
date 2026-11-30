import {expect} from 'chai';
import fs from 'fs';
import {MockResponse} from './HttpMocks';
import {RouteTestScaffolding} from './RouteTestScaffolding';
import {statusCode} from '@/common/http/statusCode';
import {ServeAsset} from '@/server/routes/ServeAsset';

// The Ubuntu font is served locally, so the app works without internet access. Three things must
// agree: the font files on disk, the @font-face rules that name them, and the list of files the
// server is willing to serve.
describe('Ubuntu font, served locally', () => {
  const less = fs.readFileSync('src/styles/ubuntu_font.less', 'utf8');
  // The stylesheet is served from the site root, so './assets/x' in it is the url path '/assets/x'.
  const fontPaths = Array.from(less.matchAll(/url\(\.\/(assets\/[^)]+)\)/g), (match) => match[1]);

  it('declares six font files', () => {
    expect(fontPaths).has.length(6);
    expect(new Set(fontPaths).size).eq(6);
  });

  for (const fontPath of fontPaths) {
    it('has and serves ' + fontPath, async () => {
      expect(fs.existsSync(fontPath), 'file on disk').is.true;

      const scaffolding = new RouteTestScaffolding();
      const res = new MockResponse();
      scaffolding.url = '/' + fontPath;
      scaffolding.req.headers['accept-encoding'] = '';
      await scaffolding.get(new ServeAsset(undefined, false), res);

      expect(res.statusCode).eq(statusCode.ok);
      expect(res.headers.get('Content-Type')).eq('font/woff2');
      expect(res.headers.get('Content-Length')).eq(fs.statSync(fontPath).size);
    });
  }

  it('is part of the main stylesheet', () => {
    const common = fs.readFileSync('src/styles/common.less', 'utf8');

    expect(common).includes('@import "./ubuntu_font.less";');
  });

  it('is not requested from Google by the page', () => {
    const html = fs.readFileSync('index.html', 'utf8');

    expect(html).not.includes('fonts.googleapis.com');
    expect(html).not.includes('fonts.gstatic.com');
  });

  it('ships with its licence', () => {
    const licence = fs.readFileSync('assets/fonts/ubuntu/LICENCE.txt', 'utf8');

    expect(licence).includes('UBUNTU FONT LICENCE');
  });
});
