import type { DirectoryEntry } from '../types';

/**
 * Curated directory of public official names and roles only.
 * No coordinates, street addresses, or place metadata are stored here —
 * all location data is resolved live via Google Maps Platform on selection.
 */
export const FEATURED_OFFICIALS: DirectoryEntry[] = [
  {
    id: 'us-president',
    name: 'Donald Trump',
    role: 'President of the United States',
    jurisdiction: 'United States',
    region: 'North America',
  },
  {
    id: 'uk-pm',
    name: 'Keir Starmer',
    role: 'Prime Minister of the United Kingdom',
    jurisdiction: 'United Kingdom',
    region: 'Europe',
  },
  {
    id: 'un-sg',
    name: 'António Guterres',
    role: 'Secretary-General of the United Nations',
    jurisdiction: 'United Nations',
    region: 'International',
  },
  {
    id: 'india-pm',
    name: 'Narendra Modi',
    role: 'Prime Minister of India',
    jurisdiction: 'India',
    region: 'Asia',
  },
  {
    id: 'france-president',
    name: 'Emmanuel Macron',
    role: 'President of France',
    jurisdiction: 'France',
    region: 'Europe',
  },
  {
    id: 'japan-pm',
    name: 'Prime Minister of Japan',
    role: 'Head of Government · Kantei',
    jurisdiction: 'Japan',
    region: 'Asia',
  },
  {
    id: 'nepal-pm',
    name: 'Prime Minister of Nepal',
    role: 'Office of the Prime Minister',
    jurisdiction: 'Nepal',
    region: 'Asia',
  },
  {
    id: 'us-speaker',
    name: 'Mike Johnson',
    role: 'Speaker of the U.S. House of Representatives',
    jurisdiction: 'United States',
    region: 'North America',
  },
  {
    id: 'nyc-mayor',
    name: 'Mayor of New York City',
    role: 'City Hall Executive Office',
    jurisdiction: 'New York, United States',
    region: 'North America',
  },
  {
    id: 'eu-commission',
    name: 'Ursula von der Leyen',
    role: 'President of the European Commission',
    jurisdiction: 'European Union',
    region: 'Europe',
  },
];
