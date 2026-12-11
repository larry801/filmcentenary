/**
 * Builds the dependency-free single-file server both deployments run: the
 * Nodaroo panel uploads it, and the Docker images copy it to `/app/build` and
 * start it with plain `node`.
 *
 * Bundling the packages in is what "no dependencies" means here: the output is
 * one file that runs under plain `node` in an empty directory.  Rollup's CommonJS
 * output also keeps circular imports working through live exports, which the
 * old `tsc-bundle` AMD loader did not — Imperial Elegy's engine imports form
 * cycles, and its match creation 500'd only in the Docker image.
 *
 * `pg-native` stays external because `pg` loads it optionally and it is a native
 * binding that cannot be bundled; the FlatFile store the panel uses never
 * reaches it.
 */
import {defineConfig} from 'vite';

export default defineConfig({
    // The port Nodaroo allocated for the panel server, baked into the bundle so
    // the uploaded file needs no environment variable to listen correctly.
    define: {__PANEL_PORT__: JSON.stringify('25664')},
    build: {
        ssr: 'server.ts',
        outDir: 'build',
        // The client bundle in build/ has to survive this build.
        emptyOutDir: false,
        // Unminified on purpose: a stack trace from the panel names real code.
        minify: false,
        target: 'node20',
        rollupOptions: {
            external: ['pg-native'],
            output: {entryFileNames: 'server.js', format: 'cjs'},
        },
    },
    ssr: {noExternal: true},
});
