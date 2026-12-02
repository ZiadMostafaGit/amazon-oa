// Dump the Go standard library's public API as JSON for the editor's Go
// completion (static/go-std.json). Run it with the Go toolchain the site uses,
// so the names and signatures are exactly that version's:
//
//	go run ./tools/gostd > static/go-std.json
//
// One entry per public std package (no internal/, vendor/, cmd/), built for
// linux/amd64 like the runner: its funcs, types (fields, methods - promoted ones
// included - and constructors), consts and vars, each with a signature and the
// first sentence of its doc.
package main

import (
	"bytes"
	"encoding/json"
	"go/ast"
	"go/build"
	"go/doc"
	"go/parser"
	"go/printer"
	"go/token"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
)

type fn struct {
	N string `json:"n"`           // name
	S string `json:"s"`           // signature without "func" and name: (s, sep string) []string
	D string `json:"d,omitempty"` // first sentence of the doc
}

type field struct {
	N string `json:"n"`
	T string `json:"t"`
}

type typ struct {
	K  string  `json:"k"`            // struct, interface, func, or the underlying type for others
	TP string  `json:"tp,omitempty"` // type parameters: [K comparable, V any]
	D  string  `json:"d,omitempty"`
	F  []field `json:"f,omitempty"` // exported struct fields (embedded: name = type)
	M  []fn    `json:"m,omitempty"` // methods, interface methods included
	C  []string `json:"c,omitempty"` // constructors: package funcs that return this type
}

type val struct {
	N string `json:"n"`
	T string `json:"t,omitempty"` // declared or implied type, "" when untyped
}

type pkg struct {
	Name string         `json:"name"`
	D    string         `json:"d,omitempty"`
	F    []fn           `json:"f,omitempty"`
	T    map[string]typ `json:"t,omitempty"`
	C    []val          `json:"c,omitempty"`
	V    []val          `json:"v,omitempty"`
}

var fset = token.NewFileSet()

func src(n ast.Node) string {
	var b bytes.Buffer
	printer.Fprint(&b, fset, n)
	return strings.Join(strings.Fields(b.String()), " ")
}

func short(p *doc.Package, text string) string {
	s := p.Synopsis(text)
	if len(s) > 110 {
		s = s[:107] + "..."
	}
	return s
}

func sig(t *ast.FuncType) string {
	s := src(t)
	return strings.TrimPrefix(s, "func")
}

func main() {
	out, err := exec.Command("go", "list", "std").Output()
	if err != nil {
		panic(err)
	}
	ctx := build.Default
	ctx.GOOS, ctx.GOARCH, ctx.CgoEnabled = "linux", "amd64", false
	all := map[string]pkg{}
	for _, path := range strings.Fields(string(out)) {
		if strings.Contains(path, "internal") || strings.HasPrefix(path, "vendor/") ||
			strings.HasPrefix(path, "cmd/") || path == "syscall" || path == "runtime/cgo" {
			continue
		}
		bp, err := ctx.Import(path, "", 0)
		if err != nil {
			continue
		}
		var files []*ast.File
		for _, name := range bp.GoFiles {
			f, err := parser.ParseFile(fset, filepath.Join(bp.Dir, name), nil, parser.ParseComments)
			if err == nil {
				files = append(files, f)
			}
		}
		if len(files) == 0 {
			continue
		}
		p, err := doc.NewFromFiles(fset, files, path, doc.AllMethods)
		if err != nil {
			continue
		}
		e := pkg{Name: p.Name, D: short(p, p.Doc), T: map[string]typ{}}
		addVals := func(vs []*doc.Value, into *[]val, typeName string) {
			for _, v := range vs {
				for _, spec := range v.Decl.Specs {
					vsp := spec.(*ast.ValueSpec)
					t := typeName
					if vsp.Type != nil {
						t = src(vsp.Type)
					}
					for _, id := range vsp.Names {
						if id.IsExported() {
							*into = append(*into, val{N: id.Name, T: t})
						}
					}
				}
			}
		}
		addVals(p.Consts, &e.C, "")
		addVals(p.Vars, &e.V, "")
		for _, f := range p.Funcs {
			e.F = append(e.F, fn{N: f.Name, S: sig(f.Decl.Type), D: short(p, f.Doc)})
		}
		for _, t := range p.Types {
			spec := t.Decl.Specs[0].(*ast.TypeSpec)
			for _, s := range t.Decl.Specs {
				if ts := s.(*ast.TypeSpec); ts.Name.Name == t.Name {
					spec = ts
				}
			}
			tt := typ{D: short(p, t.Doc)}
			if spec.TypeParams != nil {
				tt.TP = src(spec.TypeParams)
			}
			switch st := spec.Type.(type) {
			case *ast.StructType:
				tt.K = "struct"
				for _, fl := range st.Fields.List {
					ft := src(fl.Type)
					if len(fl.Names) == 0 { // embedded
						name := strings.TrimPrefix(ft, "*")
						if i := strings.LastIndex(name, "."); i >= 0 {
							name = name[i+1:]
						}
						if i := strings.Index(name, "["); i >= 0 {
							name = name[:i]
						}
						if ast.IsExported(name) {
							tt.F = append(tt.F, field{N: name, T: ft})
						}
						continue
					}
					for _, id := range fl.Names {
						if id.IsExported() {
							tt.F = append(tt.F, field{N: id.Name, T: ft})
						}
					}
				}
			case *ast.InterfaceType:
				tt.K = "interface"
				for _, m := range st.Methods.List {
					if ftype, ok := m.Type.(*ast.FuncType); ok {
						for _, id := range m.Names {
							if id.IsExported() {
								tt.M = append(tt.M, fn{N: id.Name, S: sig(ftype), D: short(p, m.Doc.Text())})
							}
						}
					}
				}
			case *ast.FuncType:
				tt.K = "func" + sig(st)
			default:
				tt.K = src(spec.Type)
				if spec.Assign.IsValid() {
					tt.K = "= " + tt.K
				}
			}
			for _, m := range t.Methods {
				if !ast.IsExported(m.Name) {
					continue
				}
				tt.M = append(tt.M, fn{N: m.Name, S: sig(m.Decl.Type), D: short(p, m.Doc)})
			}
			for _, f := range t.Funcs { // constructors are package funcs too
				e.F = append(e.F, fn{N: f.Name, S: sig(f.Decl.Type), D: short(p, f.Doc)})
				tt.C = append(tt.C, f.Name)
			}
			addVals(t.Consts, &e.C, t.Name)
			addVals(t.Vars, &e.V, t.Name)
			sort.Slice(tt.M, func(i, j int) bool { return tt.M[i].N < tt.M[j].N })
			e.T[t.Name] = tt
		}
		sort.Slice(e.F, func(i, j int) bool { return e.F[i].N < e.F[j].N })
		all[path] = e
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetEscapeHTML(false)
	enc.Encode(map[string]any{"go": runtime.Version(), "pkgs": all})
}
