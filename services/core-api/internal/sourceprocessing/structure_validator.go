package sourceprocessing

import (
	"fmt"
	"strings"
)

// The structural sanity validator (plan 037, Stage 4).
//
// Edges recovered automatically — from vector snapping, the skeleton tracer,
// or named-badge prompting — are hypotheses about a picture. The validator
// checks them against the invariants a genealogy MEANING of "parent" has, and
// names what it finds so a reviewer sees the reason, not just a red box:
//
//   - directed ancestry cycles (a people their own ancestor)
//   - degree anomalies: more than 2 parents or more than 25 direct children
//   - orphan subtrees: components with no root and no link to the main tree
//   - patrilineal mismatches: a patronymic that names someone other than the
//     attached parent (محمد بن صالح attached under خالد)

const (
	nodeMaxParents  = 2
	nodeMaxChildren = 25
	// nodeHighImpactFanout is the subtree size above which a wrong root
	// reading propagates too far to auto-verify (plan: > 20 nodes).
	nodeHighImpactFanout = 20
)

// StructureNode is one named node with its normalized head name available.
type StructureNode struct {
	ID       string `json:"id"`
	FullAr   string `json:"fullAr,omitempty"`
	Root     bool   `json:"root,omitempty"`
	Children []string
	Parents  []string
}

// StructureEdge is one directed parent→child hypothesis.
type StructureEdge struct {
	ParentID  string `json:"parentId"`
	ChildID   string `json:"childId"`
	Uncertain bool   `json:"uncertain,omitempty"`
}

// StructureFinding names one violation, with the node and its Arabic reason.
type StructureFinding struct {
	Code     string `json:"code"`
	NodeID   string `json:"nodeId,omitempty"`
	DetailAr string `json:"detailAr"`
}

func (f StructureFinding) Error() string { return f.Code + ":" + f.NodeID }

const (
	FindingCycle            = "ancestry_cycle"
	FindingTooManyParents   = "too_many_parents"
	FindingTooManyChildren  = "too_many_children"
	FindingOrphanSubtree    = "orphan_subtree"
	FindingPatrilineal      = "patrilineal_mismatch"
	FindingHighImpactRoot   = "high_impact_root"
	FindingUncertainBinding = "uncertain_binding"
)

// ValidateStructure checks the invariant set and returns every finding. It
// NEVER mutates the graph: a finding is advice for the triage lane and the
// reviewer, and an uncertain edge is_ALLOWED to be the only explanation for a
// binding — flagged, not dropped.
func ValidateStructure(nodes []StructureNode, edges []StructureEdge) []StructureFinding {
	byID := make(map[string]*StructureNode, len(nodes))
	for index := range nodes {
		byID[nodes[index].ID] = &nodes[index]
	}
	findings := []StructureFinding{}
	// Apply the edges into the in-memory graph first.
	for _, edge := range edges {
		parent, ok := byID[edge.ParentID]
		child := byID[edge.ChildID]
		if !ok || child == nil {
			findings = append(findings, StructureFinding{
				Code:     "unknown_node",
				DetailAr: "حافة تشير إلى عقدة غير موجودة",
			})
			continue
		}
		if edge.Uncertain {
			findings = append(findings, StructureFinding{
				Code:     FindingUncertainBinding,
				NodeID:   edge.ChildID,
				DetailAr: fmt.Sprintf("ارتباط غير مؤكد بين %s و %s", edge.ParentID, edge.ChildID),
			})
		}
		parent.Children = append(parent.Children, edge.ChildID)
		child.Parents = append(child.Parents, edge.ParentID)
	}
	for _, node := range nodes {
		child := byID[node.ID]
		if child == nil {
			continue
		}
		if len(unique(child.Parents)) > nodeMaxParents {
			findings = append(findings, StructureFinding{
				Code:     FindingTooManyParents,
				NodeID:   node.ID,
				DetailAr: "أكثر من والدين؛ الشجرة الأبوية لا تحمل أكثر من اثنين",
			})
		}
		if len(unique(child.Children)) > nodeMaxChildren {
			findings = append(findings, StructureFinding{
				Code:     FindingTooManyChildren,
				NodeID:   node.ID,
				DetailAr: "عدد الأبناء المباشرين يتجاوز الحد المعقول؛ راجع الربط",
			})
		}
		for _, parentID := range unique(child.Parents) {
			if byID[parentID] == nil || !patrilineMatches(child.FullAr, byID[parentID].FullAr) {
				if child.FullAr != "" && byID[parentID] != nil && byID[parentID].FullAr != "" {
					findings = append(findings, StructureFinding{
						Code:     FindingPatrilineal,
						NodeID:   node.ID,
						DetailAr: fmt.Sprintf("النسبة (بن ...) لا تطابق الاسم المرفق: %s تحت %s", child.FullAr, byID[parentID].FullAr),
					})
				}
			}
		}
	}
	findings = append(findings, ancestryCycles(byID)...)
	findings = append(findings, orphanSubtrees(byID)...)
	findings = append(findings, highImpactRoots(byID)...)
	return findings
}

// patrilineMatches reports whether a child's patronymic names the parent (or
// is absent/uninformative — absence is never a finding, only a mismatch is).
func patrilineMatches(childFullAr, parentFullAr string) bool {
	childFullAr, parentFullAr = strings.TrimSpace(childFullAr), strings.TrimSpace(parentFullAr)
	if childFullAr == "" || parentFullAr == "" {
		return true
	}
	patronym := ArabicPatronymOf(childFullAr)
	if patronym == "" {
		return true
	}
	parentHead := ArabicNameHead(parentFullAr)
	if parentHead == "" || patronym == "" {
		return true
	}
	// The patronymic must match the parent's head at the dot-confusion floor,
	// NOT exactly: the same chart writes one name both shaded and clear.
	return ArabicNameSimilarity(patronym, parentHead) >= 0.8
}

// ancestryCycles finds directed cycles with a colored DFS.
func ancestryCycles(byID map[string]*StructureNode) []StructureFinding {
	const (
		white = 0
		gray  = 1
		black = 2
	)
	colors := make(map[string]int, len(byID))
	var findings []StructureFinding
	seen := map[string]bool{}
	var visit func(id string, stack []string)
	visit = func(id string, stack []string) {
		colors[id] = gray
		stack = append(stack, id)
		node := byID[id]
		for _, child := range node.Children {
			switch colors[child] {
			case white:
				visit(child, stack)
			case gray:
				cycleFrom := 0
				for index, member := range stack {
					if member == child {
						cycleFrom = index
						break
					}
				}
				key := strings.Join(stack[cycleFrom:], ">")
				if !seen[key] {
					seen[key] = true
					findings = append(findings, StructureFinding{
						Code:     FindingCycle,
						NodeID:   child,
						DetailAr: fmt.Sprintf("حلقة نسب: %s", strings.Join(stack[cycleFrom:], " ← ")),
					})
				}
			}
		}
		colors[id] = black
	}
	for id := range byID {
		if colors[id] == white {
			visit(id, nil)
		}
	}
	return findings
}

// orphanSubtrees finds weakly-connected components that are not the largest
// component: on a single family chart the whole page is one tree, so any
// smaller disconnected fragment is an orphan the tracer or the segmenter cut.
func orphanSubtrees(byID map[string]*StructureNode) []StructureFinding {
	visited := map[string]bool{}
	componentOf := map[string][]string{}
	ids := sortedKeys(byID)
	for _, id := range ids {
		if visited[id] {
			continue
		}
		component := []string{}
		queue := []string{id}
		visited[id] = true
		for len(queue) > 0 {
			current := queue[0]
			queue = queue[1:]
			component = append(component, current)
			node := byID[current]
			for _, neighbour := range append(append([]string{}, node.Parents...), node.Children...) {
				if !visited[neighbour] {
					visited[neighbour] = true
					queue = append(queue, neighbour)
				}
			}
		}
		sortStrings(component)
		for _, member := range component {
			componentOf[member] = component
		}
	}
	// The largest component (ties: lexicographically first) is the tree; the
	// rest are orphans.
	largest := []string{}
	for _, id := range ids {
		if component := componentOf[id]; len(component) > len(largest) ||
			(len(component) == len(largest) && len(component) > 0 && component[0] < largest[0]) {
			largest = component
		}
	}
	largestKey := strings.Join(largest, "\x00")
	var findings []StructureFinding
	seen := map[string]bool{}
	for _, id := range ids {
		component := componentOf[id]
		if len(component) < 2 {
			continue
		}
		key := strings.Join(component, "\x00")
		if key == largestKey || seen[key] {
			continue
		}
		seen[key] = true
		findings = append(findings, StructureFinding{
			Code:     FindingOrphanSubtree,
			NodeID:   component[0],
			DetailAr: "مجموعة غير موصولة بالشجرة الرئيسة؛ راجع ربطها",
		})
	}
	return findings
}

func sortedComponentKey(component []string) string { return strings.Join(component, "\x00") }

// highImpactRoots names the roots whose subtree fans out beyond the plan's
// threshold so triage can force a human eye on exactly those.
func highImpactRoots(byID map[string]*StructureNode) []StructureFinding {
	var findings []StructureFinding
	for _, id := range sortedKeys(byID) {
		node := byID[id]
		if len(node.Parents) > 0 {
			continue
		}
		if subtreeSize(byID, id) > nodeHighImpactFanout {
			findings = append(findings, StructureFinding{
				Code:     FindingHighImpactRoot,
				NodeID:   id,
				DetailAr: "جذر يمتد لأكثر من عشرين عقدة؛ خطأ في قراءته ينتشر في الفرع كله",
			})
		}
	}
	return findings
}

func subtreeSize(byID map[string]*StructureNode, rootID string) int {
	visited := map[string]bool{rootID: true}
	queue := []string{rootID}
	size := 0
	for len(queue) > 0 {
		current := queue[0]
		queue = queue[1:]
		size++
		for _, child := range byID[current].Children {
			if !visited[child] {
				visited[child] = true
				queue = append(queue, child)
			}
		}
	}
	return size
}

// AncestorDepths returns, for every node in the graph, its longest ancestry
// depth from a root — the signal the privacy guard uses for generation depth.
func AncestorDepths(byID map[string]*StructureNode) map[string]int {
	depths := map[string]int{}
	var depth func(id string, guard int) int
	depth = func(id string, guard int) int {
		if guard > len(byID) {
			return 0
		}
		if cached, ok := depths[id]; ok {
			return cached
		}
		node := byID[id]
		best := 0
		for _, parent := range node.Parents {
			if byID[parent] == nil {
				continue
			}
			if candidate := depth(parent, guard+1) + 1; candidate > best {
				best = candidate
			}
		}
		depths[id] = best
		return best
	}
	for id := range byID {
		depth(id, 0)
	}
	return depths
}

func unique(values []string) []string {
	seen := make(map[string]struct{}, len(values))
	out := values[:0]
	for _, value := range values {
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	return out
}

func sortStrings(values []string) {
	for i := 1; i < len(values); i++ {
		for j := i; j > 0 && values[j] < values[j-1]; j-- {
			values[j], values[j-1] = values[j-1], values[j]
		}
	}
}

func sortedKeys[V any](byID map[string]V) []string {
	keys := make([]string, 0, len(byID))
	for key := range byID {
		keys = append(keys, key)
	}
	sortStrings(keys)
	return keys
}
