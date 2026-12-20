import type { LiveOwner } from './client-api';

export const ownerQueryLimit = 120;

function nameForSearch(name: string) {
  return name.normalize('NFC').toLowerCase()
    .replace(/[\u200c\u200d]/gu, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

export function matchingOwners(owners: readonly LiveOwner[], query: string) {
  const phrase = nameForSearch(query);
  return owners.map((owner, index) => ({ owner, number: index + 1 }))
    .filter(({ owner }) => !phrase || nameForSearch(owner.fullName).includes(phrase));
}
