'use strict';

const { createSchema } = require('./helpers/sharedDb');

module.exports = async () => {
  createSchema();
};
