/**
 * Public precompiled-helper entry.
 *
 * AOT output must not import these helpers from the package barrel: the barrel
 * pulls `components.ts`, which pulls every directive, and importing it from an
 * already-initializing declaration module can drop late-defined directives.
 * Keeping the helpers on their own entry gives AOT a stable public surface
 * without deep `@tsdi/components/src/...` references.
 */
export { applyPrecompiledComponent, applyPrecompiledDirective } from './decorators/precompiled';
