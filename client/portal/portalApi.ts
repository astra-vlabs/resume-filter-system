import { createClient } from '../src/api';

// Separate token from the HR app: a portal session only ever reaches /api/portal.
export const { api, getToken, setToken, setUnauthorisedHandler } = createClient('rfs.portal.token', '/api/portal');
