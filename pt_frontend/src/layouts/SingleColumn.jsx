export default function SingleColumn({ header, tags, main, widgets, footer }) {
  return (
    <div className="layout-wrap layout-single-column">
      {header}
      {tags}
      {main}
      {widgets}
      {footer}
    </div>
  )
}
