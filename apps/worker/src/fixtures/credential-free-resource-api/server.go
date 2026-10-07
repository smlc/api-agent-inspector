package main

import (
	"encoding/json"
	"net/http"
)

type resource struct {
	ID string `json:"id"`
}

func newResourceHandler(writer http.ResponseWriter, request *http.Request) {
	if request.Method != http.MethodPost {
		writer.WriteHeader(http.StatusMethodNotAllowed)
		return
	}

	writer.Header().Set("Content-Type", "application/json")
	writer.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(writer).Encode(resource{ID: "resource-1"})
}
