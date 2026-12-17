// Ported from recharts 3.11.3 test/component/Customized.spec.tsx.
import { describe, expect, test } from "vitest";
import { render, screen } from "@solidjs/testing-library";
import type { JSX } from "@solidjs/web";
import { Customized } from "../../src";

describe("<Customized />", () => {
  test("Render customized component by React.element", () => {
    function CustomEl(): JSX.Element {
      return <rect data-testid="customized-svg-element" />;
    }
    render(() => (
      <svg>
        <Customized component={<CustomEl />} />
      </svg>
    ));
    expect(screen.getByTestId("customized-svg-element")).toBeTruthy();
  });

  test("Render customized component by Function", () => {
    const Custom = (): JSX.Element => <rect data-testid="customized-svg-element" />;

    render(() => (
      <svg>
        <Customized component={Custom} />
      </svg>
    ));
    expect(screen.getByTestId("customized-svg-element")).toBeTruthy();
  });
});
