/** Whether this browser has seen what is new in the redesign (not part of the saved progress). */
import { create } from 'zustand';
import { local } from './safe.ts';
import { useUI } from './ui.tsx';

const SEEN_KEY = 'tarkovfieldbook.news';
const NEWS = 'redesign-2026-12';

export const newsSeen = () => local.get(SEEN_KEY) === NEWS;

/** Unseen news puts a dot on the top bar's news button; the button goes once the card has been read. */
export const useNews = create<{ unseen: boolean }>(() => ({ unseen: !newsSeen() }));

export const markNewsSeen = () => {
  local.set(SEEN_KEY, NEWS);
  useNews.setState({ unseen: false });
};

/** Closes the news card; the news counts as read. */
export function closeTour() {
  useUI.getState().set({ tour: false });
  markNewsSeen();
}
