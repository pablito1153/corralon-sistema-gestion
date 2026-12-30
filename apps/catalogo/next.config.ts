import type {NextConfig} from 'next';
import {resolve} from 'node:path';
const workspaceRoot=resolve('../..');
const config:NextConfig={transpilePackages:['@peuser/shared'],reactStrictMode:false,devIndicators:false,turbopack:{root:workspaceRoot},outputFileTracingRoot:workspaceRoot};
export default config;
