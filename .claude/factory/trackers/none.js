'use strict';
// The default tracker: none. The cards in the project's folder are the whole record; nothing is sent anywhere.
module.exports = () => ({ name: 'none', create: async () => null, update: async () => null, link: () => null });
