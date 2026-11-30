import path from 'path';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import CopyWebpackPlugin from 'copy-webpack-plugin';
import { fileURLToPath } from 'url';
import webpack from 'webpack';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const resolvePackage = (pkg) => path.dirname(fileURLToPath(import.meta.resolve(`${pkg}/package.json`)));

export const packageJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));

const reviewDir = path.resolve(__dirname, 'review');
const reviewYears = fs.existsSync(reviewDir)
    ? fs.readdirSync(reviewDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(reviewDir, entry.name, 'index.html')))
        .map((entry) => entry.name)
    : [];

const secretsPath = path.resolve(__dirname, '.secrets');
if (fs.existsSync(secretsPath)) {
    const secretsContent = fs.readFileSync(secretsPath, 'utf-8');
    for (const line of secretsContent.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
            const [key, ...rest] = trimmed.split('=');
            const val = rest.join('=').trim().replace(/^["']|["']$/g, '');
            if (!process.env[key.trim()]) {
                process.env[key.trim()] = val;
            }
        }
    }
}

export default (env, { appVersion }) => {
    return {
        entry: './src/js/index.js',
        cache: {
            type: 'filesystem',
            buildDependencies: {
                config: [fileURLToPath(import.meta.url)],
            },
        },
        module: {
            rules: [
                {
                    test: /abaddon1_shard\.png$/,
                    type: 'asset/resource',
                    generator: {
                        filename: 'images/abaddon1_shard.png',
                    },
                },
                {
                    test: /\.(png|svg|jpg|jpeg|gif)$/i,
                    include: [
                        path.resolve(__dirname, 'gen/flags')
                    ],
                    exclude: [
                        /abaddon1_shard\.png$/
                    ],
                    type: 'asset/resource',
                    generator: {
                        filename: 'images/flag-icons/[name].[contenthash:8][ext]',
                    },
                },
                {
                    test: /\.(png|svg|jpg|jpeg|gif)$/i,
                    exclude: [
                        path.resolve(__dirname, 'gen/flags'),
                        /abaddon1_shard\.png$/,
                        resolvePackage('leaflet')
                    ],
                    type: 'asset/resource',
                    generator: {
                        filename: 'images/[name].[contenthash:8][ext]',
                    },
                },
                {
                    test: /\.(png|svg|jpg|jpeg|gif)$/i,
                    include: [
                        resolvePackage('leaflet')
                    ],
                    type: 'asset/resource',
                    generator: {
                        filename: 'images/markers/[name][ext]',
                        emit: false,
                    },
                },
                // Markers are copied manually below to ensure the complete set (shadows, @2x) is present.
                // The rule above handles path resolution for files explicitly imported or used in CSS.
            ],
        },
        plugins: [
            new webpack.DefinePlugin({
                __APP_VERSION__: JSON.stringify(appVersion),
                __CARTO_API_KEY__: JSON.stringify(process.env.CARTO_API_KEY || ''),
                __REVIEW_YEARS__: JSON.stringify(reviewYears),
            }),
            new HtmlWebpackPlugin({
                template: './index.html',
                favicon: './src/images/abaddon1_shard.png',
                meta: {
                    viewport: 'width=device-width, initial-scale=1',
                    description: 'Interactive map of Ingress shard events, tracking shard movements, links, scores, and site statistics across seasons.',
                    'og:type': { property: 'og:type', content: 'website' },
                    'og:site_name': { property: 'og:site_name', content: 'Ingress Shards Map' },
                    'og:url': { property: 'og:url', content: 'https://ingress-shards.github.io/' },
                    'og:title': { property: 'og:title', content: 'Ingress Shards Map' },
                    'og:description': { property: 'og:description', content: 'Interactive map of Ingress shard events, tracking shard movements, links, scores, and site statistics across seasons.' },
                    'twitter:card': 'summary',
                }
            }),
            new CopyWebpackPlugin({
                patterns: [
                    {
                        from: path.join(resolvePackage('maplibre-gl'), 'dist', 'maplibre-gl-worker.mjs'),
                        to: 'js/maplibre-gl-worker.mjs',
                    },
                    {
                        from: path.join(resolvePackage('maplibre-gl'), 'dist', 'maplibre-gl-shared.mjs'),
                        to: 'js/maplibre-gl-shared.mjs',
                    },
                    {
                        from: path.join(resolvePackage('leaflet'), 'dist', 'images'),
                        to: 'images/markers',
                    },
                    {
                        from: path.resolve(__dirname, 'conf/event_blueprints.json'),
                        to: 'public/conf/',
                        transform(content) {
                            const blueprints = JSON.parse(content.toString());
                            blueprints.version = appVersion;
                            return JSON.stringify(blueprints, null, 2);
                        },
                    },
                    {
                        from: path.resolve(__dirname, 'conf/series_metadata.json'),
                        to: 'public/conf/',
                        transform(content) {
                            const metadata = JSON.parse(content.toString());
                            metadata.version = appVersion;
                            return JSON.stringify(metadata, null, 2);
                        },
                    },
                    {
                        from: path.resolve(__dirname, 'gen/series_geocode.json'),
                        to: 'public/conf/',
                        transform(content) {
                            const geocode = JSON.parse(content.toString());
                            geocode.version = appVersion;
                            return JSON.stringify(geocode, null, 2);
                        },
                    },
                    {
                        from: path.resolve(__dirname, 'gen/data'),
                        to: 'data/',
                        noErrorOnMissing: true,
                    },
                    {
                        from: path.resolve(__dirname, 'docs/assets/shard-site.png'),
                        to: 'images/',
                    },
                    {
                        from: path.resolve(__dirname, 'src/images/ornament-icons'),
                        to: 'images/ornament-icons',
                    },
                    {
                        from: path.resolve(__dirname, 'review'),
                        to: 'review',
                        noErrorOnMissing: true,
                    },
                ]
            }),
            {
                apply: (compiler) => {
                    compiler.hooks.thisCompilation.tap('GenerateVersionFile', (compilation) => {
                        compilation.hooks.processAssets.tap(
                            {
                                name: 'GenerateVersionFile',
                                stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL,
                            },
                            (assets) => {
                                const content = JSON.stringify({ version: appVersion }, null, 2);
                                assets['public/conf/version.json'] = new webpack.sources.RawSource(content);
                            }
                        );
                    });
                }
            }
        ],
        resolve: {
            alias: {
                'leaflet.motion': fileURLToPath(import.meta.resolve('leaflet.motion/dist/leaflet.motion.min.js')),
            }
        },
        output: {
            path: path.resolve(__dirname, 'dist'),
            filename: '[name].bundle.js',
            chunkFilename: 'js/[name].[contenthash:8].js',
            assetModuleFilename: 'images/[hash][ext][query]',
            clean: true,
            publicPath: '/',
        }
    };
};
