function Section(props) {
  return (
    <section class="section" style={{ '--section-color': props.color?.trim() || 'var(--color-sky-600)' }}>
      <h2 class="section-title">
        {typeof props.title === 'function' ? props.title() : props.title}
      </h2>
      <div class={`section-content ${props.classContent || ''}`.trim()}>
        {props.children}
      </div>
    </section>
  );
}

export default Section;
