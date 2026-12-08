import { Hono } from 'hono';
import { graphql } from 'ponder';
import { db } from 'ponder:api';
import schema from 'ponder:schema';

const app = new Hono();

app.use('/graphql', graphql({ db: db as never, schema }));

export default app;
