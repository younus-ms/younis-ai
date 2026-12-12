import { localApi } from './offline/local.js';
export async function api(method, path, body) {
  return localApi(method, path, body);
}
