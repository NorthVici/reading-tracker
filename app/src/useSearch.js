import { createContext, useContext } from 'react';

export const SearchContext = createContext({ openSearch: () => {} });

// Lets any page header open the app-wide library search (see SearchProvider).
export function useSearch() {
  return useContext(SearchContext);
}
