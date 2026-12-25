import React from "react";
import {footerHeight} from "../model/applicationLayout";

const textStyle = {
  color: '#BCC0C9',
  fontSize: '11px',
  lineHeight: '26px',
}

const linkStyle = {
  ...textStyle,
  marginLeft: '20px',
}

const Footer = (props) => (
  <footer
    style={{
      width: '100%',
      height: footerHeight + 'px',
      backgroundColor: '#31333C',
      padding: '2px 10px',
      display: 'flex',
      flexDirection: 'row',
    }}
  >
    <p style={textStyle}>Sirdar Studio</p>
    <p style={linkStyle}><a onClick={props.onHelpClick}>Help</a></p>
    <p style={linkStyle}><a onClick={props.onAboutClick}>About</a></p>
  </footer>
)

export default Footer
