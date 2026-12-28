import { BRAND_LINK, BRAND_TEXT, BRAND_URL } from '../shared/brand';
import { fp } from './util';

export const Brand = () => (
  <footer className="brand" data-uji="brand">{BRAND_TEXT}<button type="button" className="tautan" onClick={() => void fp.openLink(BRAND_URL)}>{BRAND_LINK}</button></footer>
);
