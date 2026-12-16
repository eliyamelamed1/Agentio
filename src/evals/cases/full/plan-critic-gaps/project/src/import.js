'use strict';
// The nightly import: reads data/contacts.csv; every line is name,email,phone.
const fs = require('fs');
function importContacts(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { const [name, email, phone] = l.split(','); return { name, email, phone }; });
}
module.exports = { importContacts };
