declare module 'virtual:workspace-html' {
  const template: string
  export const guides: Record<string, import('../../workspace/src/guide-document').Markup>
  export default template
}
