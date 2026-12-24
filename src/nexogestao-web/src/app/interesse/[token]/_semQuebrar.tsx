"use client";

import { Component, type ReactNode } from "react";

// Se a parte do Pix der erro em algum celular, ela some sozinha e o resto da página continua aparecendo.
export default class SemQuebrar extends Component<{ children: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false };
  static getDerivedStateFromError() {
    return { quebrou: true };
  }
  render() {
    return this.state.quebrou ? null : this.props.children;
  }
}
