import { getReceiptImages, MAX_RECEIPT_PHOTOS } from '@/lib/receiptImages';

describe('receiptImages', () => {
  it('returns no images when the expense has no receipt', () => {
    expect(getReceiptImages({})).toEqual([]);
    expect(getReceiptImages({ moreReceiptImages: ['b'] })).toEqual([]);
  });

  it('returns the first photo followed by the extra photos in order', () => {
    expect(getReceiptImages({ receiptImage: 'a' })).toEqual(['a']);
    expect(getReceiptImages({ receiptImage: 'a', moreReceiptImages: ['b', 'c'] })).toEqual(['a', 'b', 'c']);
  });

  it('allows five photos per expense', () => {
    expect(MAX_RECEIPT_PHOTOS).toBe(5);
  });
});
