package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestNewResourceHandlerCreatesResource(t *testing.T) {
	request := httptest.NewRequest(http.MethodPost, "/v1/resources", nil)
	response := httptest.NewRecorder()

	newResourceHandler(response, request)

	if response.Code != http.StatusCreated {
		t.Fatalf("expected status %d, got %d", http.StatusCreated, response.Code)
	}
}
