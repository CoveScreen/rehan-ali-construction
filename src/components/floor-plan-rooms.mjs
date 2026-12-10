const sharedSpaces = ['LIVING', 'KITCHEN', 'BATHROOM']

export function createRoomLabels(bedrooms) {
  if (!Number.isInteger(bedrooms) || bedrooms < 1 || bedrooms > 6) {
    throw new RangeError('Bedroom count must be an integer from 1 to 6.')
  }
  return [
    ...Array.from({ length: bedrooms }, (_, index) => `BEDROOM ${index + 1}`),
    ...sharedSpaces
  ]
}
