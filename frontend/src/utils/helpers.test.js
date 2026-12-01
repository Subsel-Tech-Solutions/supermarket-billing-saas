import { formatCsvRows, getErrorMessage, sanitizeCsvCell } from "./helpers";

test("prefers a useful server-provided error message", () => {
  expect(getErrorMessage({ response: { data: { message: "Invalid product price" } } })).toBe("Invalid product price");
});

test("uses consistent messages for network, timeout, and server failures", () => {
  expect(getErrorMessage({ request: {} })).toBe("Unable to connect to the server. Check your connection and try again.");
  expect(getErrorMessage({ code: "ECONNABORTED" })).toBe("The request timed out. Please try again.");
  expect(getErrorMessage({ response: { status: 503, data: {} }, message: "Request failed with status code 503" })).toBe(
    "The server couldn't complete the request. Please try again.",
  );
});

test("falls back to ordinary error details or a generic message", () => {
  expect(getErrorMessage(new Error("Could not parse file"))).toBe("Could not parse file");
  expect(getErrorMessage(null)).toBe("Something went wrong. Please try again.");
});

test("neutralizes spreadsheet formula injection in CSV cells while preserving numbers", () => {
  expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
  expect(sanitizeCsvCell("+1+1")).toBe("'+1+1");
  expect(sanitizeCsvCell("-@SUM(A1:A2)")).toBe("'-@SUM(A1:A2)");
  expect(sanitizeCsvCell("@IMPORTXML()")).toBe("'@IMPORTXML()");
  expect(sanitizeCsvCell("\t=1+1")).toBe("'\t=1+1");
  expect(sanitizeCsvCell(-42.5)).toBe("-42.5");
  expect(sanitizeCsvCell("-42.50")).toBe("-42.50");
  expect(sanitizeCsvCell("Basmati Rice")).toBe("Basmati Rice");
  expect(formatCsvRows([["=1+1", -10, 'Quote "test"']])).toBe('"\'=1+1","-10","Quote ""test"""');
});
