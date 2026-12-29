import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./errors";
import { logger } from "./logger";

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    timestamp: string;
    [key: string]: unknown;
  };
}

/**
 * Creates a standard success response
 */
export function successResponse<T>(data: T, status = 200, meta?: Record<string, unknown>) {
  const payload: ApiResponse<T> = {
    success: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      ...meta,
    },
  };
  return NextResponse.json(payload, { status });
}

/**
 * Creates a standard error response from any caught error
 */
export function errorResponse(error: unknown, defaultMessage = "An unexpected error occurred", status = 500) {
  if (error instanceof ZodError) {
    logger.warn("API Validation Error", { issues: error.issues });
    const payload: ApiResponse = {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Validation failed",
        details: error.flatten(),
      },
      meta: {
        timestamp: new Date().toISOString(),
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  if (error instanceof AppError) {
    logger.warn(`API Error [${error.code}]: ${error.message}`, { statusCode: error.statusCode });
    const payload: ApiResponse = {
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
      meta: {
        timestamp: new Date().toISOString(),
      },
    };
    return NextResponse.json(payload, { status: error.statusCode });
  }

  const message = error instanceof Error ? error.message : defaultMessage;
  logger.error("Unhandled API Server Error", error);

  const payload: ApiResponse = {
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message,
    },
    meta: {
      timestamp: new Date().toISOString(),
    },
  };
  return NextResponse.json(payload, { status });
}
