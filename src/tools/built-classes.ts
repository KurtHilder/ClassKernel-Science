// Class names that the code puts together, such as `tm-${layout}`, by their first part. The build leaves out the
// styles whose class names it can't find in the code (vite.config.ts), and it can't find these, so it keeps every
// style that starts like one of them. ClassKernel Science's own.

export const BUILT_CLASSES: RegExp[] = [/^(tm|zone|mark|em-tm|em-board|pe-board|rf|wm|site-group)-/];
