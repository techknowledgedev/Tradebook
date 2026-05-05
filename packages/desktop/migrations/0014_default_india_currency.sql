UPDATE settings
SET
  currency_code = 'INR',
  currency_symbol = '₹'
WHERE currency_code = 'PKR'
  OR currency_symbol = 'Rs.';
