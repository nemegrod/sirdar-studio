import React from 'react';
import { Button } from 'semantic-ui-react';

export const editOnlyTitle = 'Available in edit mode';

// A disabled Semantic button gets no pointer events, so a span has the title.
// `disabledTitle` disables the button also in edit mode, for another reason.
export const EditOnlyButton = ({
  viewModeActive,
  disabledTitle,
  ...buttonProps
}) => {
  const title = viewModeActive ? editOnlyTitle : disabledTitle;
  return title ? (
    <span
      title={title}
      style={{ display: 'inline-block', float: buttonProps.floated }}
    >
      <Button {...buttonProps} disabled />
    </span>
  ) : (
    <Button {...buttonProps} />
  );
};
