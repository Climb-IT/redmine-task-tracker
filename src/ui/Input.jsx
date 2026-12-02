import { createUniqueId } from 'solid-js';

function Input(props) {
  const id = createUniqueId();
  return (
    <div class="form-field">
      {props.label && <label for={id}>{props.label}</label>}
      <input
        type={props.type || 'text'}
        id={id}
        name={props.name}
        value={props.value || ''}
        placeholder={props.placeholder}
        maxLength={props.maxLength}
        min={props.min}
        max={props.max}
        step={props.step}
        aria-describedby={props.describedBy}
        onInput={props.onInput}
        onChange={props.onChange}
      />
    </div>
  );
}

export default Input;
