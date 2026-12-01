import { describe, expect, it } from 'vitest';
import { validateCustomer } from './NewCustomerPage';

describe('validateCustomer', () => {
  it('accepts a complete customer, and a missing phone', () => {
    expect(validateCustomer('Meera Nair', 'meera@example.com', '+91 98200 12345')).toEqual([]);
    expect(validateCustomer('Meera Nair', 'meera@example.com', '')).toEqual([]);
  });

  it('reports every problem at once', () => {
    expect(validateCustomer(' ', 'not-an-email', 'abc')).toHaveLength(3);
  });

  it('limits the name to 100 characters', () => {
    expect(validateCustomer('x'.repeat(101), 'a@b.co', '')).toEqual(['Full name must be at most 100 characters.']);
  });
});
