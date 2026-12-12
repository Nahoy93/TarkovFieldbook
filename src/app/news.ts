/** Whether this browser has seen what is new in the redesign (not part of the saved progress). */
import { local } from './safe.ts';

const SEEN_KEY = 'tarkovfieldbook.news';
const NEWS = 'redesign-2026-12';

export const newsSeen = () => local.get(SEEN_KEY) === NEWS;
export const markNewsSeen = () => local.set(SEEN_KEY, NEWS);
