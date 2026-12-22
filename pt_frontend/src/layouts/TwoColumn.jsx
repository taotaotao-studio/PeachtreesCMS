export default function TwoColumn({ header, tags, main, widgets, footer, sidebarPosition = 'left' }) {
  const positionClass = sidebarPosition === 'right' ? 'sidebar-right' : 'sidebar-left'

  return (
    <div className={`layout-wrap layout-two-column ${positionClass}`}>
      <div className="sidebar">
        {header}
        {tags}
        {widgets}
      </div>
      <div className="maincon">
        {main}
        {footer}
      </div>
    </div>
  )
}
